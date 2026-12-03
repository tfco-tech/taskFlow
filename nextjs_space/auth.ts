import NextAuth from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import { PrismaAdapter } from '@auth/prisma-adapter';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  adapter: PrismaAdapter(prisma),
  session: { strategy: 'jwt' },
  pages: {
    signIn: '/login',
  },
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        login: { label: 'Login', type: 'text' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.login || !credentials?.password) return null;
        const user = await prisma.user.findUnique({
          where: { login: (credentials.login as string).trim().toLowerCase() },
          include: { department: true },
        });
        if (!user) return null;
        const isValid = await bcrypt.compare(credentials.password as string, user.password);
        if (!isValid) return null;
        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          departmentId: user.departmentId,
          isSuperAdmin: user.isSuperAdmin,
          teamAccess: user.teamAccess,
          canMultiAssign: user.canMultiAssign,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user as any).role;
        token.departmentId = (user as any).departmentId;
        token.isSuperAdmin = (user as any).isSuperAdmin ?? false;
        token.teamAccess = (user as any).teamAccess ?? 'FULL';
        token.canMultiAssign = !!(user as any).canMultiAssign;
        return token;
      }
      if (!token.id) return token;

      // Re-read on every session check: admins may change the department, role or
      // permissions while the user stays logged in on a long-lived JWT.
      try {
        const fresh = await prisma.user.findUnique({
          where: { id: token.id as string },
          select: {
            role: true,
            departmentId: true,
            isSuperAdmin: true,
            teamAccess: true,
            canMultiAssign: true,
          },
        });
        if (!fresh) return null; // account deleted: end the session
        Object.assign(token, fresh);
      } catch (e) {
        // Throwing here would log the user out on a transient DB error.
        console.error('JWT refresh from DB failed, keeping existing claims', e);
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.id as string;
        (session.user as any).role = token.role as string;
        (session.user as any).departmentId = token.departmentId as string | null;
        (session.user as any).isSuperAdmin = !!token.isSuperAdmin;
        (session.user as any).teamAccess = (token.teamAccess as string) ?? 'FULL';
        (session.user as any).canMultiAssign = !!token.canMultiAssign;
      }
      return session;
    },
  },
});
