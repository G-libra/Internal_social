export interface Brief { id: string; fullName: string; position: string | null; avatarUrl: string | null }
export type Scope = 'ALL' | 'DEPARTMENT' | 'GROUP' | 'OWN';
export interface SessionUser {
  id: string; employeeId: string; email: string; fullName: string; position: string | null; departmentId: string | null;
  avatarUrl: string | null; roles: string[]; permissions: Record<string, Scope[]>;
}
export interface PageInfo { nextCursor: string | null; hasMore: boolean }
export interface Paged<T> { items: T[]; pageInfo: PageInfo }
export type ReactionType = 'LIKE' | 'LOVE' | 'HAHA' | 'WOW' | 'SAD' | 'ANGRY';
export type Visibility = 'INTERNAL' | 'DEPARTMENT' | 'GROUP' | 'CUSTOM';

export interface Media { id: string; type: 'IMAGE' | 'VIDEO' | 'FILE' | 'LINK'; fileName: string | null; mimeType: string | null; sizeBytes: number | null; url: string | null }
export interface Post {
  id: string; title: string | null; content: string; visibility: Visibility; status: string; isPinned: boolean; commentsDisabled: boolean;
  reactionCount: number; commentCount: number; shareCount: number; publishedAt: string | null; createdAt: string; editedAt: string | null;
  author: Brief; group: { id: string; name: string } | null; department: { id: string; name: string } | null; media: Media[];
  hashtags: { name: string; displayName: string }[]; myReaction: ReactionType | null; bookmarked: boolean;
  can: { edit: boolean; delete: boolean; moderate: boolean };
}
export interface Comment {
  id: string; postId: string; parentId: string | null; depth: number; deleted: boolean; content: string | null; author: Brief | null;
  reactionCount: number; replyCount: number; createdAt: string; editedAt: string | null; myReaction: ReactionType | null;
  can: { edit: boolean; delete: boolean }; replies?: Comment[];
}
export interface Group {
  id: string; name: string; slug: string; description: string | null; privacy: 'PUBLIC' | 'PRIVATE'; memberCount: number; requirePostApproval: boolean;
  owner: Brief; avatarUrl: string | null; coverUrl: string | null; myMembership: { role: string; status: string } | null;
  can: { manage: boolean; manageMembers: boolean };
}
export interface UserProfile {
  id: string; employeeId: string; fullName: string; position: string | null; department: { id: string; name: string } | null;
  avatarUrl: string | null; coverUrl: string | null; email: string | null; phone: string | null; joinDate: string | null; workLocation: string | null;
  bio: string | null; skills: string[]; interests: string[]; followerCount: number; followingCount: number; status?: string;
  isFollowing?: boolean; isMe?: boolean; postCount?: number; roles?: string[]; privacy?: { showEmail: boolean; showPhone: boolean };
}
export interface Notification {
  id: string; type: string; targetType: string | null; targetId: string | null; data: Record<string, unknown>; readAt: string | null;
  createdAt: string; actor: Brief | null;
}
export interface Conversation {
  id: string; type: 'DIRECT' | 'GROUP'; name: string | null; avatarUrl: string | null; lastMessageAt: string | null;
  lastMessagePreview: string | null; unreadCount: number; members: (Brief & { role: string; lastReadAt: string | null })[];
}
export interface Message {
  id: string; conversationId: string; type: string; content: string | null; deleted: boolean; createdAt: string; sender: Brief;
  attachments: { id: string; fileName: string; mimeType: string; sizeBytes: number; url: string | null }[];
  replyTo: { id: string; content: string | null; senderName: string } | null;
}
export interface NewsItem {
  id: string; type: string; title: string; summary: string | null; content?: string; status: string; isFeatured: boolean; isPinned: boolean;
  publishedAt: string | null; viewCount: number; coverUrl: string | null; author: Brief;
}
export interface EventItem {
  id: string; title: string; description: string | null; startAt: string; endAt: string; location: string | null; capacity: number | null;
  goingCount: number; isCancelled: boolean; organizer: Brief; myRsvp: 'GOING' | 'MAYBE' | 'NOT_GOING' | null; can: { manage: boolean };
}
export interface DocItem {
  id: string; title: string; description: string | null; category: string; currentVersion: number; downloadCount: number; createdAt: string;
  uploadedBy: Brief; file: { fileName: string; mimeType: string; sizeBytes: number; previewable: boolean } | null; can: { manage: boolean };
  versions?: { version: number; fileName: string; changeNote: string | null; createdAt: string; uploadedBy: Brief; sizeBytes: number }[];
}
export interface DeptNode { id: string; code: string; name: string; description: string | null; memberCount: number; manager: Brief | null; children: DeptNode[] }
