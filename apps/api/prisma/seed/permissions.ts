/**
 * Default RBAC catalogue. Stored in the DB (roles, permissions, role_permissions)
 * so administrators can reconfigure it via the Permission Matrix screen.
 * Scope semantics (enforced by policies in the API layer):
 *   ALL        - any resource
 *   DEPARTMENT - resources of the actor's department (and its sub-departments)
 *   GROUP      - resources of groups where the actor holds an admin/moderator role
 *   OWN        - resources created by / belonging to the actor
 * A user's effective scope for a permission is the broadest scope among all roles
 * assigned to them.
 */

export type Scope = 'ALL' | 'DEPARTMENT' | 'GROUP' | 'OWN';

export const PERMISSIONS = [
  { code: 'USER_VIEW', module: 'users', description: 'Xem hồ sơ người dùng' },
  { code: 'USER_CREATE', module: 'users', description: 'Tạo và import người dùng' },
  { code: 'USER_UPDATE', module: 'users', description: 'Sửa, khóa/mở khóa, đặt lại mật khẩu, gán vai trò' },
  { code: 'USER_DELETE', module: 'users', description: 'Xóa người dùng' },
  { code: 'POST_VIEW', module: 'posts', description: 'Xem bài viết (còn bị giới hạn bởi quyền riêng tư)' },
  { code: 'POST_CREATE', module: 'posts', description: 'Đăng bài viết' },
  { code: 'POST_UPDATE', module: 'posts', description: 'Sửa bài viết' },
  { code: 'POST_DELETE', module: 'posts', description: 'Xóa bài viết' },
  { code: 'POST_MODERATE', module: 'posts', description: 'Ẩn/khóa/ghim bài viết, kiểm duyệt' },
  { code: 'GROUP_CREATE', module: 'groups', description: 'Tạo nhóm' },
  { code: 'GROUP_UPDATE', module: 'groups', description: 'Sửa thông tin nhóm' },
  { code: 'GROUP_DELETE', module: 'groups', description: 'Xóa nhóm' },
  { code: 'GROUP_MANAGE_MEMBER', module: 'groups', description: 'Duyệt/xóa thành viên nhóm' },
  { code: 'REPORT_VIEW', module: 'moderation', description: 'Xem báo cáo vi phạm' },
  { code: 'REPORT_RESOLVE', module: 'moderation', description: 'Xử lý báo cáo vi phạm' },
  { code: 'SYSTEM_SETTING', module: 'system', description: 'Cấu hình hệ thống' },
  // Extra permissions required to cover modules the brief did not list:
  { code: 'AUDIT_VIEW', module: 'system', description: 'Xem nhật ký hoạt động' },
  { code: 'ROLE_MANAGE', module: 'system', description: 'Cấu hình vai trò và ma trận quyền' },
  { code: 'DEPARTMENT_MANAGE', module: 'departments', description: 'Quản lý phòng ban' },
  { code: 'NEWS_PUBLISH', module: 'news', description: 'Đăng tin tức/thông báo' },
  { code: 'EVENT_MANAGE', module: 'events', description: 'Quản lý sự kiện' },
  { code: 'DOCUMENT_MANAGE', module: 'documents', description: 'Quản lý tài liệu' },
] as const;

export type PermissionCode = (typeof PERMISSIONS)[number]['code'];

export const ROLES = [
  { code: 'SUPER_ADMIN', name: 'Super Admin', description: 'Toàn quyền hệ thống' },
  { code: 'ADMIN', name: 'Admin', description: 'Quản trị nội dung và người dùng' },
  { code: 'MODERATOR', name: 'Moderator', description: 'Kiểm duyệt nội dung' },
  { code: 'DEPARTMENT_MANAGER', name: 'Trưởng phòng', description: 'Quản lý phạm vi phòng ban' },
  { code: 'GROUP_ADMIN', name: 'Quản trị nhóm', description: 'Quản lý phạm vi nhóm được giao' },
  { code: 'EMPLOYEE', name: 'Nhân viên', description: 'Quyền cơ bản của mọi người dùng' },
] as const;

export type RoleCode = (typeof ROLES)[number]['code'];

type Matrix = Record<RoleCode, Partial<Record<PermissionCode, Scope>>>;

const ALL_PERMISSIONS = Object.fromEntries(PERMISSIONS.map((p) => [p.code, 'ALL'])) as Record<
  PermissionCode,
  Scope
>;

export const ROLE_PERMISSIONS: Matrix = {
  SUPER_ADMIN: ALL_PERMISSIONS,
  ADMIN: {
    USER_VIEW: 'ALL',
    USER_CREATE: 'ALL',
    USER_UPDATE: 'ALL',
    POST_VIEW: 'ALL',
    POST_CREATE: 'ALL',
    POST_UPDATE: 'ALL',
    POST_DELETE: 'ALL',
    POST_MODERATE: 'ALL',
    GROUP_CREATE: 'ALL',
    GROUP_UPDATE: 'ALL',
    GROUP_DELETE: 'ALL',
    GROUP_MANAGE_MEMBER: 'ALL',
    REPORT_VIEW: 'ALL',
    REPORT_RESOLVE: 'ALL',
    AUDIT_VIEW: 'ALL',
    DEPARTMENT_MANAGE: 'ALL',
    NEWS_PUBLISH: 'ALL',
    EVENT_MANAGE: 'ALL',
    DOCUMENT_MANAGE: 'ALL',
  },
  MODERATOR: {
    USER_VIEW: 'DEPARTMENT',
    POST_VIEW: 'ALL',
    POST_CREATE: 'ALL',
    POST_DELETE: 'ALL',
    POST_MODERATE: 'ALL',
    GROUP_CREATE: 'ALL',
    GROUP_MANAGE_MEMBER: 'GROUP',
    REPORT_VIEW: 'ALL',
    REPORT_RESOLVE: 'ALL',
  },
  DEPARTMENT_MANAGER: {
    USER_VIEW: 'DEPARTMENT',
    USER_UPDATE: 'DEPARTMENT',
    POST_VIEW: 'ALL',
    POST_CREATE: 'ALL',
    POST_UPDATE: 'DEPARTMENT',
    POST_DELETE: 'DEPARTMENT',
    GROUP_CREATE: 'ALL',
    DEPARTMENT_MANAGE: 'DEPARTMENT',
    NEWS_PUBLISH: 'DEPARTMENT',
    EVENT_MANAGE: 'DEPARTMENT',
    DOCUMENT_MANAGE: 'DEPARTMENT',
  },
  GROUP_ADMIN: {
    USER_VIEW: 'GROUP',
    POST_VIEW: 'ALL',
    POST_CREATE: 'ALL',
    POST_UPDATE: 'GROUP',
    POST_DELETE: 'GROUP',
    POST_MODERATE: 'GROUP',
    GROUP_CREATE: 'ALL',
    GROUP_UPDATE: 'GROUP',
    GROUP_DELETE: 'GROUP',
    GROUP_MANAGE_MEMBER: 'GROUP',
    REPORT_VIEW: 'GROUP',
    EVENT_MANAGE: 'GROUP',
    DOCUMENT_MANAGE: 'GROUP',
  },
  EMPLOYEE: {
    USER_VIEW: 'ALL',
    USER_UPDATE: 'OWN',
    POST_VIEW: 'ALL',
    POST_CREATE: 'ALL',
    POST_UPDATE: 'OWN',
    POST_DELETE: 'OWN',
    GROUP_CREATE: 'ALL',
  },
};
