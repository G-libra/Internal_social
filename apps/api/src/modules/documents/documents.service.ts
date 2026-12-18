import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { Errors } from '../../common/errors';
import { cursorArgs, toPage } from '../../common/pagination';
import type { AuthUser } from '../../common/types';
import { sanitizePlain } from '../../common/utils/text';
import { ALLOWED_FILES, validateUpload } from '../../common/utils/sniff';
import { PrismaService } from '../../database/prisma.service';
import { AccessService } from '../core/access.service';
import { AuditService } from '../core/audit.service';
import { StorageService, USER_BRIEF_SELECT } from '../core/storage.service';
import { CreateDocumentDto, DocumentListQuery } from './documents.dto';

const DOC_EXT = new Set(['pdf', 'docx', 'xlsx', 'pptx', 'jpg', 'jpeg', 'png', 'zip']);
const INLINE_PREVIEW = new Set(['application/pdf', 'image/png', 'image/jpeg']);
const INCLUDE = {
  uploadedBy: { select: USER_BRIEF_SELECT }, department: { select: { id: true, name: true } },
  versions: { orderBy: { version: 'desc' }, take: 1, select: { version: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true } },
} satisfies Prisma.DocumentInclude;
type Row = Prisma.DocumentGetPayload<{ include: typeof INCLUDE }>;
type Upload = { originalname: string; buffer: Buffer };

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  private async visibleWhere(user: AuthUser): Promise<Prisma.DocumentWhereInput> {
    const clauses = (await this.access.visibleClauses(user, { ownerField: 'uploadedById', groups: true, viewers: true })) as Prisma.DocumentWhereInput[];
    return { deletedAt: null, OR: clauses };
  }

  private async views(user: AuthUser, rows: Row[]) {
    const ctx = await this.access.ctxFor(user);
    return Promise.all(rows.map(async (d) => {
      const v = d.versions[0];
      return {
        id: d.id, title: d.title, description: d.description, category: d.category, visibility: d.visibility, department: d.department,
        currentVersion: d.currentVersion, downloadCount: d.downloadCount, createdAt: d.createdAt, updatedAt: d.updatedAt,
        uploadedBy: await this.storage.brief(d.uploadedBy),
        file: v ? { fileName: v.fileName, mimeType: v.mimeType, sizeBytes: Number(v.sizeBytes), previewable: INLINE_PREVIEW.has(v.mimeType) } : null,
        can: { manage: this.access.allows(user, ctx, 'DOCUMENT_MANAGE', { ownerId: d.uploadedById, departmentId: d.departmentId, groupId: d.groupId }) },
      };
    }));
  }

  async list(user: AuthUser, q: DocumentListQuery) {
    const rows = await this.prisma.document.findMany({
      where: {
        AND: [await this.visibleWhere(user)],
        ...(q.category ? { category: q.category } : {}),
        ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: INCLUDE, ...cursorArgs(q),
    });
    const page = toPage(rows, q.limit);
    return { items: await this.views(user, page.items), pageInfo: page.pageInfo };
  }

  async byIds(user: AuthUser, ids: string[]) {
    if (!ids.length) return [];
    const rows = await this.prisma.document.findMany({ where: { id: { in: ids }, AND: [await this.visibleWhere(user)] }, include: INCLUDE });
    rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    return this.views(user, rows);
  }

  async assertVisible(user: AuthUser, id: string): Promise<Row> {
    const d = await this.prisma.document.findFirst({ where: { id, AND: [await this.visibleWhere(user)] }, include: INCLUDE });
    if (!d) throw Errors.notFound('Tài liệu');
    return d;
  }

  async get(user: AuthUser, id: string) {
    const d = await this.assertVisible(user, id);
    const versions = await this.prisma.document.findUniqueOrThrow({
      where: { id },
      select: { versions: { orderBy: { version: 'desc' }, include: { uploadedBy: { select: USER_BRIEF_SELECT } } } },
    });
    return {
      ...(await this.views(user, [d]))[0],
      versions: await Promise.all(versions.versions.map(async (v) => ({
        version: v.version, fileName: v.fileName, mimeType: v.mimeType, sizeBytes: Number(v.sizeBytes), changeNote: v.changeNote,
        createdAt: v.createdAt, uploadedBy: await this.storage.brief(v.uploadedBy),
      }))),
    };
  }

  private async storeFile(docId: string, version: number, file: Upload) {
    const fileName = (Buffer.from(file.originalname, 'latin1').toString('utf8').split(/[\\/]/).pop() ?? 'file').slice(0, 200);
    const check = validateUpload(fileName, file.buffer);
    if (!check.ok) throw Errors.custom(400, 'INVALID_FILE', check.reason);
    if (!DOC_EXT.has(check.ext)) throw Errors.custom(400, 'INVALID_FILE', `Tài liệu chỉ nhận: ${[...DOC_EXT].join(', ')}`);
    const storageKey = `documents/${docId}/v${version}.${check.ext}`;
    await this.storage.put(storageKey, file.buffer, ALLOWED_FILES[check.ext].mime, { filename: encodeURIComponent(fileName) });
    return { storageKey, fileName, mimeType: check.mime, sizeBytes: BigInt(file.buffer.length), checksumSha256: createHash('sha256').update(file.buffer).digest('hex') };
  }

  async create(user: AuthUser, dto: CreateDocumentDto, file: Upload) {
    const visibility = dto.visibility ?? 'INTERNAL';
    const departmentId = visibility === 'DEPARTMENT' ? dto.departmentId ?? user.departmentId : null;
    const groupId = visibility === 'GROUP' ? dto.groupId ?? null : null;
    if (visibility === 'DEPARTMENT' && !departmentId) throw Errors.validation('Cần chọn phòng ban');
    if (visibility === 'GROUP' && !groupId) throw Errors.validation('Cần chọn nhóm');
    if (!(await this.access.can(user, 'DOCUMENT_MANAGE', { departmentId, groupId }))) throw Errors.forbidden('Bạn không có quyền tải tài liệu lên ở phạm vi này');
    const viewers = visibility === 'CUSTOM' ? (await this.prisma.user.findMany({ where: { id: { in: dto.viewerIds ?? [] }, status: 'ACTIVE', deletedAt: null }, select: { id: true } })).map((u) => u.id) : [];
    if (visibility === 'CUSTOM' && viewers.length === 0) throw Errors.validation('Cần chọn ít nhất một người được xem');

    const id = randomUUID();
    const stored = await this.storeFile(id, 1, file);
    await this.prisma.document.create({
      data: {
        id, title: sanitizePlain(dto.title), description: dto.description ? sanitizePlain(dto.description) : null, category: dto.category,
        visibility, departmentId, groupId, uploadedById: user.id, currentVersion: 1,
        versions: { create: { version: 1, ...stored, changeNote: 'Phát hành lần đầu', uploadedById: user.id } },
        viewers: { create: viewers.map((userId) => ({ userId })) },
      },
    });
    await this.audit.log({ userId: user.id, action: 'DOCUMENT_UPLOAD', targetType: 'document', targetId: id, metadata: { category: dto.category, visibility } });
    return this.get(user, id);
  }

  private async manageable(user: AuthUser, id: string) {
    const d = await this.prisma.document.findFirst({ where: { id, deletedAt: null } });
    if (!d) throw Errors.notFound('Tài liệu');
    if (!(await this.access.can(user, 'DOCUMENT_MANAGE', { ownerId: d.uploadedById, departmentId: d.departmentId, groupId: d.groupId }))) throw Errors.forbidden();
    return d;
  }

  async addVersion(user: AuthUser, id: string, file: Upload, changeNote?: string) {
    const d = await this.manageable(user, id);
    const version = d.currentVersion + 1;
    const stored = await this.storeFile(id, version, file);
    await this.prisma.$transaction([
      this.prisma.documentVersion.create({ data: { documentId: id, version, ...stored, changeNote: changeNote ? sanitizePlain(changeNote) : null, uploadedById: user.id } }),
      this.prisma.document.update({ where: { id }, data: { currentVersion: version } }),
    ]);
    await this.audit.log({ userId: user.id, action: 'DOCUMENT_VERSION', targetType: 'document', targetId: id, metadata: { version } });
    return this.get(user, id);
  }

  async remove(user: AuthUser, id: string) {
    await this.manageable(user, id);
    await this.prisma.document.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ userId: user.id, action: 'DOCUMENT_DELETE', targetType: 'document', targetId: id });
  }

  private async versionOf(user: AuthUser, id: string, version?: number) {
    const d = await this.assertVisible(user, id);
    const v = await this.prisma.documentVersion.findUnique({ where: { documentId_version: { documentId: id, version: version && version > 0 ? version : d.currentVersion } } });
    if (!v) throw Errors.notFound('Phiên bản');
    return v;
  }

  async download(user: AuthUser, id: string, version?: number) {
    const v = await this.versionOf(user, id, version);
    await this.prisma.document.update({ where: { id }, data: { downloadCount: { increment: 1 } } });
    return { url: await this.storage.sign(v.storageKey, { download: v.fileName, ttl: 300 }), fileName: v.fileName, version: v.version };
  }

  async preview(user: AuthUser, id: string, version?: number) {
    const v = await this.versionOf(user, id, version);
    if (!INLINE_PREVIEW.has(v.mimeType)) throw Errors.custom(415, 'PREVIEW_UNSUPPORTED', 'Định dạng này chưa hỗ trợ xem trước; hãy tải xuống');
    return { url: await this.storage.sign(v.storageKey, { inline: true, ttl: 300 }), mimeType: v.mimeType, fileName: v.fileName };
  }
}
