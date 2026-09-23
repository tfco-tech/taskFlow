import 'next-auth';

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      email: string;
      name: string;
      role: string;
      departmentId: string | null;
      isSuperAdmin?: boolean;
      teamAccess?: string;
      canMultiAssign?: boolean;
    };
  }

  interface User {
    role?: string;
    departmentId?: string | null;
    isSuperAdmin?: boolean;
    teamAccess?: string;
    canMultiAssign?: boolean;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string;
    role: string;
    departmentId: string | null;
    isSuperAdmin?: boolean;
    teamAccess?: string;
    canMultiAssign?: boolean;
  }
}
