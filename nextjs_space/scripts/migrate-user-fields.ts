import { config } from 'dotenv';
import path from 'path';
import { execSync } from 'child_process';
import { PrismaClient } from '@prisma/client';

config({ path: path.resolve(process.cwd(), '.env.local'), override: true });

const prisma = new PrismaClient();

async function columnExists(table: string, column: string): Promise<boolean> {
  const rows = await prisma.$queryRawUnsafe<{ exists: boolean }[]>(`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = '${table}'
        AND column_name = '${column}'
    ) AS "exists"
  `);
  return Boolean(rows[0]?.exists);
}

async function main() {
  console.log('Checking User table columns...');

  if (!(await columnExists('User', 'login'))) {
    console.log('Adding login column and backfilling from email...');
    await prisma.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN "login" TEXT`);
    await prisma.$executeRawUnsafe(`
      UPDATE "User"
      SET "login" = LOWER(SPLIT_PART("email", '@', 1))
      WHERE "login" IS NULL OR "login" = ''
    `);
    await prisma.$executeRawUnsafe(`
      UPDATE "User" u
      SET "login" = u."login" || '_' || LEFT(u."id", 6)
      WHERE EXISTS (
        SELECT 1 FROM "User" u2
        WHERE u2."login" = u."login" AND u2."id" <> u."id"
      )
    `);
    await prisma.$executeRawUnsafe(`ALTER TABLE "User" ALTER COLUMN "login" SET NOT NULL`);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "User_login_key" ON "User"("login")
    `);
  }

  if (!(await columnExists('User', 'telegram'))) {
    console.log('Adding telegram column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "User" ADD COLUMN "telegram" TEXT NOT NULL DEFAULT ''
    `);
  }

  if (!(await columnExists('User', 'slackId'))) {
    console.log('Adding slackId column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "User" ADD COLUMN "slackId" TEXT NOT NULL DEFAULT ''
    `);
  }

  if (!(await columnExists('User', 'slackName'))) {
    console.log('Adding slackName column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "User" ADD COLUMN "slackName" TEXT NOT NULL DEFAULT ''
    `);
  }

  // Backfill empty Slack names from login for display in team hierarchy.
  await prisma.$executeRawUnsafe(`
    UPDATE "User"
    SET "slackName" = '@' || "login"
    WHERE "slackName" IS NULL OR "slackName" = ''
  `);

  if (!(await columnExists('User', 'passwordPlain'))) {
    console.log('Adding passwordPlain column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "User" ADD COLUMN "passwordPlain" TEXT
    `);
  }

  if (!(await columnExists('User', 'isSuperAdmin'))) {
    console.log('Adding isSuperAdmin column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "User" ADD COLUMN "isSuperAdmin" BOOLEAN NOT NULL DEFAULT false
    `);
  }

  console.log('User fields migration complete.');
  console.log('Syncing Prisma schema...');
  execSync('npx prisma db push', { stdio: 'inherit', env: process.env });

  try {
    execSync('npx prisma generate', { stdio: 'inherit', env: process.env });
  } catch {
    console.warn(
      'Prisma generate failed (dev server may lock query engine). Stop `npm run dev` and run: npx prisma generate',
    );
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
