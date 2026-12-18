import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from '../../common/errors';
import { cursorArgs, toPage } from '../../common/pagination';
import type { AuthUser } from '../../common/types';
import { sanitizePlain } from '../../common/utils/text';
import { PrismaService } from '../../database/prisma.service';
import { AccessService } from '../core/access.service';
import { AuditService } from '../core/audit.service';
import { StorageService, USER_BRIEF_SELECT } from '../core/storage.service';
import { CreateEventDto, EventListQuery, UpdateEventDto } from './events.dto';

const INCLUDE = {
  organizer: { select: USER_BRIEF_SELECT }, group: { select: { id: true, name: true } }, department: { select: { id: true, name: true } },
} satisfies Prisma.EventInclude;
type Row = Prisma.EventGetPayload<{ include: typeof INCLUDE }>;

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  private async visibleWhere(user: AuthUser): Promise<Prisma.EventWhereInput> {
    const clauses = (await this.access.visibleClauses(user, { ownerField: 'organizerId', groups: true })) as Prisma.EventWhereInput[];
    return { deletedAt: null, OR: clauses };
  }

  private async views(user: AuthUser, rows: Row[]) {
    const mine = rows.length
      ? await this.prisma.eventParticipant.findMany({ where: { userId: user.id, eventId: { in: rows.map((r) => r.id) } } })
      : [];
    const rsvp = new Map(mine.map((m) => [m.eventId, m.rsvp]));
    const ctx = await this.access.ctxFor(user);
    return Promise.all(rows.map(async (e) => ({
      id: e.id, title: e.title, description: e.description, startAt: e.startAt, endAt: e.endAt, location: e.location,
      visibility: e.visibility, capacity: e.capacity, goingCount: e.goingCount, isCancelled: e.isCancelled,
      organizer: await this.storage.brief(e.organizer), group: e.group, department: e.department, myRsvp: rsvp.get(e.id) ?? null,
      can: { manage: this.access.allows(user, ctx, 'EVENT_MANAGE', { ownerId: e.organizerId, departmentId: e.departmentId, groupId: e.groupId }) },
    })));
  }

  async list(user: AuthUser, q: EventListQuery) {
    const now = new Date();
    const base = await this.visibleWhere(user);
    const where: Prisma.EventWhereInput =
      q.scope === 'mine' ? { AND: [base, { participants: { some: { userId: user.id, rsvp: { in: ['GOING', 'MAYBE'] } } } }] }
      : q.scope === 'past' ? { AND: [base, { endAt: { lt: now } }] }
      : { AND: [base, { endAt: { gte: now } }] };
    const rows = await this.prisma.event.findMany({
      where, orderBy: [{ startAt: q.scope === 'past' ? 'desc' : 'asc' }, { id: 'asc' }], include: INCLUDE, ...cursorArgs(q),
    });
    const page = toPage(rows, q.limit);
    return { items: await this.views(user, page.items), pageInfo: page.pageInfo };
  }

  private async findVisible(user: AuthUser, id: string): Promise<Row> {
    const e = await this.prisma.event.findFirst({ where: { id, AND: [await this.visibleWhere(user)] }, include: INCLUDE });
    if (!e) throw Errors.notFound('Sự kiện');
    return e;
  }

  async get(user: AuthUser, id: string) { return (await this.views(user, [await this.findVisible(user, id)]))[0]; }

  async participants(user: AuthUser, id: string) {
    await this.findVisible(user, id);
    const rows = await this.prisma.eventParticipant.findMany({
      where: { eventId: id }, orderBy: { respondedAt: 'asc' }, take: 500, include: { user: { select: USER_BRIEF_SELECT } },
    });
    return Promise.all(rows.map(async (p) => ({ user: await this.storage.brief(p.user), rsvp: p.rsvp, respondedAt: p.respondedAt })));
  }

  private checkTimes(start: Date, end: Date) {
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) throw Errors.validation('Thời gian kết thúc phải sau thời gian bắt đầu');
  }

  async create(user: AuthUser, dto: CreateEventDto) {
    const start = new Date(dto.startAt);
    const end = new Date(dto.endAt);
    this.checkTimes(start, end);
    let visibility = dto.visibility ?? 'INTERNAL';
    let departmentId: string | null = null;
    let groupId: string | null = null;
    if (dto.groupId) { visibility = 'GROUP'; groupId = dto.groupId; }
    else if (visibility === 'GROUP') throw Errors.validation('Cần chọn nhóm');
    if (visibility === 'DEPARTMENT') {
      departmentId = dto.departmentId ?? user.departmentId;
      if (!departmentId) throw Errors.validation('Cần chọn phòng ban');
    }
    if (!(await this.access.can(user, 'EVENT_MANAGE', { departmentId, groupId }))) throw Errors.forbidden('Bạn không có quyền tạo sự kiện ở phạm vi này');
    const e = await this.prisma.event.create({
      data: {
        title: sanitizePlain(dto.title), description: dto.description ? sanitizePlain(dto.description) : null, startAt: start, endAt: end,
        location: dto.location ? sanitizePlain(dto.location) : null, organizerId: user.id, visibility, departmentId, groupId, capacity: dto.capacity ?? null,
      },
      select: { id: true },
    });
    await this.audit.log({ userId: user.id, action: 'EVENT_CREATE', targetType: 'event', targetId: e.id });
    return this.get(user, e.id);
  }

  private async manageable(user: AuthUser, id: string) {
    const e = await this.prisma.event.findFirst({ where: { id, deletedAt: null } });
    if (!e) throw Errors.notFound('Sự kiện');
    if (!(await this.access.can(user, 'EVENT_MANAGE', { ownerId: e.organizerId, departmentId: e.departmentId, groupId: e.groupId }))) throw Errors.forbidden();
    return e;
  }

  async update(user: AuthUser, id: string, dto: UpdateEventDto) {
    const e = await this.manageable(user, id);
    const start = dto.startAt ? new Date(dto.startAt) : e.startAt;
    const end = dto.endAt ? new Date(dto.endAt) : e.endAt;
    this.checkTimes(start, end);
    if (dto.capacity !== undefined && dto.capacity < e.goingCount) throw Errors.conflict('Sức chứa nhỏ hơn số người đã đăng ký tham gia');
    await this.prisma.event.update({
      where: { id },
      data: {
        title: dto.title ? sanitizePlain(dto.title) : undefined, description: dto.description !== undefined ? sanitizePlain(dto.description) : undefined,
        startAt: start, endAt: end, location: dto.location !== undefined ? sanitizePlain(dto.location) : undefined, capacity: dto.capacity, isCancelled: dto.isCancelled,
      },
    });
    await this.audit.log({ userId: user.id, action: 'EVENT_UPDATE', targetType: 'event', targetId: id, metadata: { fields: Object.keys(dto) } });
    return this.get(user, id);
  }

  async remove(user: AuthUser, id: string) {
    await this.manageable(user, id);
    await this.prisma.event.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ userId: user.id, action: 'EVENT_DELETE', targetType: 'event', targetId: id });
  }

  /** RSVP. The event row is locked so the capacity check and going_count stay consistent under concurrency. */
  async rsvp(user: AuthUser, id: string, status: 'GOING' | 'MAYBE' | 'NOT_GOING') {
    const e = await this.findVisible(user, id);
    if (e.isCancelled) throw Errors.conflict('Sự kiện đã bị hủy');
    if (e.endAt < new Date()) throw Errors.conflict('Sự kiện đã kết thúc');
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${id}::uuid FOR UPDATE`;
      if (status === 'GOING' && e.capacity !== null) {
        const going = await tx.eventParticipant.count({ where: { eventId: id, rsvp: 'GOING', NOT: { userId: user.id } } });
        if (going >= e.capacity) throw Errors.custom(409, 'EVENT_FULL', 'Sự kiện đã đủ số lượng người tham gia');
      }
      await tx.eventParticipant.upsert({
        where: { eventId_userId: { eventId: id, userId: user.id } },
        create: { eventId: id, userId: user.id, rsvp: status }, update: { rsvp: status, respondedAt: new Date() },
      });
      const going = await tx.eventParticipant.count({ where: { eventId: id, rsvp: 'GOING' } });
      await tx.event.update({ where: { id }, data: { goingCount: going } });
    });
    return this.get(user, id);
  }
}
