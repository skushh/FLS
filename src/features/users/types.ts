export type Grant = {
  userRoleId: number;
  roleId: number;
  code: string;
  name: string;
  rank: number;
  scopeType: "GLOBAL" | "DIVISION" | "SUB_OFFICE";
  scopeId: number;
  scopeName: string | null;
  grantedAt: string;
};

export type UserRow = {
  id: number;
  username: string;
  email: string | null;
  status: "ACTIVE" | "DISABLED" | "LOCKED";
  mustChangePassword: boolean;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  employeeId: number;
  employeeNo: string;
  fullName: string;
  position: string | null;
  departmentName: string;
  roles: Grant[];
};

export type Role = {
  id: number;
  code: string;
  name: string;
  description: string | null;
  rank: number;
  isSystem: boolean;
  userCount: number;
  permissions: string[];
};

export const isLocked = (u: Pick<UserRow, "lockedUntil">) => !!u.lockedUntil && new Date(u.lockedUntil) > new Date();
