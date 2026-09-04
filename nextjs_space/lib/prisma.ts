import { PrismaClient } from '@prisma/client';
import { config } from 'dotenv';
import path from 'path';

if (process.env.NODE_ENV !== 'production') {
  config({ path: path.join(process.cwd(), '.env.local'), override: true });
}

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaUrl?: string;
};

function createClient() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set. Copy .env.example to .env.local for local development.');
  }

  return new PrismaClient({
    datasources: {
      db: { url: databaseUrl },
    },
  });
}

const currentUrl = process.env.DATABASE_URL;

const needsNewClient =
  !globalForPrisma.prisma ||
  globalForPrisma.prismaUrl !== currentUrl ||
  // After schema updates, an old global client can miss new delegates until recreate.
  typeof (globalForPrisma.prisma as { teamProduct?: { findMany?: unknown } } | undefined)
    ?.teamProduct?.findMany !== 'function';

if (needsNewClient) {
  void globalForPrisma.prisma?.$disconnect();
  globalForPrisma.prisma = createClient();
  globalForPrisma.prismaUrl = currentUrl;
}

if (!globalForPrisma.prisma) {
  throw new Error('Failed to initialize Prisma client');
}

export const prisma: PrismaClient = globalForPrisma.prisma;
