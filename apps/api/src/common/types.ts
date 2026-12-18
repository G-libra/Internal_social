import type { Request } from 'express';

export type Scope = 'ALL' | 'DEPARTMENT' | 'GROUP' | 'OWN';

export interface AuthUser {
  id: string;
  employeeId: string;
  email: string;
  fullName: string;
  position: string | null;
  departmentId: string | null;
  avatarKey: string | null;
  status: string;
  roles: string[];
  /** permission code -> every scope granted by any of the user's roles */
  perms: Record<string, Scope[]>;
}

export interface RequestWithUser extends Request {
  user: AuthUser;
}

export interface Resource {
  ownerId?: string | null;
  departmentId?: string | null;
  groupId?: string | null;
}
