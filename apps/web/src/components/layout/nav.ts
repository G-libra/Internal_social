import { Bell, Bookmark, Building2, CalendarDays, FileText, Home, Layers, MessageCircle, Newspaper, Users, UserSquare2, type LucideIcon } from 'lucide-react';

export interface NavItem { href: string; label: string; icon: LucideIcon }
export const NAV: NavItem[] = [
  { href: '/', label: 'Trang chủ', icon: Home },
  { href: '/feed', label: 'Bảng tin', icon: Layers },
  { href: '/groups', label: 'Nhóm', icon: Users },
  { href: '/departments', label: 'Phòng ban', icon: Building2 },
  { href: '/people', label: 'Nhân sự', icon: UserSquare2 },
  { href: '/news', label: 'Tin tức', icon: Newspaper },
  { href: '/events', label: 'Sự kiện', icon: CalendarDays },
  { href: '/documents', label: 'Tài liệu', icon: FileText },
  { href: '/bookmarks', label: 'Bookmark', icon: Bookmark },
  { href: '/messages', label: 'Tin nhắn', icon: MessageCircle },
  { href: '/notifications', label: 'Thông báo', icon: Bell },
];
export const ADMIN_NAV = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/users', label: 'Người dùng' },
  { href: '/departments', label: 'Phòng ban' },
  { href: '/admin/roles', label: 'Vai trò & Quyền' },
  { href: '/admin/moderation', label: 'Kiểm duyệt & Báo cáo' },
  { href: '/news', label: 'Tin tức' },
  { href: '/events', label: 'Sự kiện' },
  { href: '/documents', label: 'Tài liệu' },
  { href: '/admin/audit', label: 'Audit Log' },
  { href: '/admin/settings', label: 'System Settings' },
];
