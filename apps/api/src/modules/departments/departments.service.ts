import { Injectable } from '@nestjs/common';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/types';
import { PrismaService } from '../../database/prisma.service';
import { AccessService } from '../core/access.service';
import { AuditService } from '../core/audit.service';
import { StorageService, USER_BRIEF_SELECT } from '../core/storage.service';
import { CreateDepartmentDto, UpdateDepartmentDto } from './departments.dto';

interface Node { id: string; code: string; name: string; description: string | null; parentId: string | null; memberCount: number; manager: unknown; children: Node[] }

@Injectable()
export class DepartmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  /** Whole organisation tree in 2 queries (departments + member counts); assembled in memory. */
  async tree(): Promise<Node[]> {
    const [depts, counts] = await Promise.all([
      this.prisma.department.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], include: { manager: { select: USER_BRIEF_SELECT } } }),
      this.prisma.user.groupBy({ by: ['departmentId'], where: { deletedAt: null, status: 'ACTIVE' }, _count: { _all: true } }),
    ]);
    const countBy = new Map(counts.map((c) => [c.departmentId, c._count._all]));
    const nodes = new Map<string, Node>();
    for (const d of depts) {
      nodes.set(d.id, {
        id: d.id, code: d.code, name: d.name, description: d.description, parentId: d.parentId,
        memberCount: countBy.get(d.id) ?? 0, manager: d.manager ? await this.storage.brief(d.manager) : null, children: [],
      });
    }
    const roots: Node[] = [];
    for (const n of nodes.values()) (n.parentId && nodes.get(n.parentId) ? nodes.get(n.parentId)!.children : roots).push(n);
    return roots;
  }

  async get(id: string) {
    const d = await this.prisma.department.findUnique({
      where: { id },
      include: { manager: { select: USER_BRIEF_SELECT }, parent: { select: { id: true, name: true } }, children: { select: { id: true, name: true, code: true } } },
    });
    if (!d) throw Errors.notFound('Phòng ban');
    const memberCount = await this.prisma.user.count({ where: { departmentId: id, deletedAt: null, status: 'ACTIVE' } });
    return { ...d, manager: d.manager ? await this.storage.brief(d.manager) : null, memberCount };
  }

  private async assertManage(user: AuthUser, departmentId: string | null) {
    if (!(await this.access.can(user, 'DEPARTMENT_MANAGE', { departmentId }))) throw Errors.forbidden();
  }

  async create(user: AuthUser, dto: CreateDepartmentDto) {
    await this.assertManage(user, dto.parentId ?? null);
    if (dto.parentId === undefined && !this.access.hasAll(user, 'DEPARTMENT_MANAGE')) throw Errors.forbidden('Chỉ quản trị viên được tạo phòng ban gốc');
    if (dto.managerId && !(await this.prisma.user.findFirst({ where: { id: dto.managerId, deletedAt: null } }))) throw Errors.notFound('Trưởng phòng');
    const d = await this.prisma.department.create({ data: { ...dto, code: dto.code.toUpperCase() } });
    await this.audit.log({ userId: user.id, action: 'DEPARTMENT_CREATE', targetType: 'department', targetId: d.id });
    return this.get(d.id);
  }

  async update(user: AuthUser, id: string, dto: UpdateDepartmentDto) {
    const dept = await this.prisma.department.findUnique({ where: { id } });
    if (!dept) throw Errors.notFound('Phòng ban');
    await this.assertManage(user, id);
    if (dto.parentId !== undefined && dto.parentId !== null) {
      const { sub } = await this.access.departmentTree(id);
      if (sub.has(dto.parentId)) throw Errors.validation('Không thể chuyển phòng ban vào chính nhánh con của nó');
      if (!this.access.hasAll(user, 'DEPARTMENT_MANAGE')) throw Errors.forbidden('Chỉ quản trị viên được thay đổi cấu trúc cây');
    }
    await this.prisma.department.update({ where: { id }, data: dto });
    await this.audit.log({ userId: user.id, action: 'DEPARTMENT_UPDATE', targetType: 'department', targetId: id, metadata: { fields: Object.keys(dto) } });
    return this.get(id);
  }

  async remove(user: AuthUser, id: string) {
    await this.assertManage(user, id);
    if (!this.access.hasAll(user, 'DEPARTMENT_MANAGE')) throw Errors.forbidden();
    const [children, members] = await Promise.all([
      this.prisma.department.count({ where: { parentId: id } }),
      this.prisma.user.count({ where: { departmentId: id, deletedAt: null } }),
    ]);
    if (children > 0 || members > 0) throw Errors.conflict('Phòng ban còn phòng ban con hoặc nhân viên; hãy chuyển họ trước khi xóa');
    await this.prisma.department.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'DEPARTMENT_DELETE', targetType: 'department', targetId: id });
  }
}
