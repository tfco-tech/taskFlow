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

  const teamAccessType = await prisma.$queryRawUnsafe<{ exists: boolean }[]>(`
    SELECT EXISTS (
      SELECT 1 FROM pg_type WHERE typname = 'TeamAccess'
    ) AS "exists"
  `);
  if (!teamAccessType[0]?.exists) {
    console.log('Creating TeamAccess enum...');
    await prisma.$executeRawUnsafe(`
      CREATE TYPE "TeamAccess" AS ENUM ('NONE', 'OWN_DEPARTMENT', 'FULL')
    `);
  }

  if (!(await columnExists('User', 'teamAccess'))) {
    console.log('Adding teamAccess column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "User"
      ADD COLUMN "teamAccess" "TeamAccess" NOT NULL DEFAULT 'FULL'
    `);
  }

  if (!(await columnExists('User', 'teamShowAdmins'))) {
    console.log('Adding teamShowAdmins column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "User"
      ADD COLUMN "teamShowAdmins" BOOLEAN NOT NULL DEFAULT false
    `);
  }

  const teamDeptVisibilityType = await prisma.$queryRawUnsafe<{ exists: boolean }[]>(`
    SELECT EXISTS (
      SELECT 1 FROM pg_type WHERE typname = 'TeamDepartmentVisibility'
    ) AS "exists"
  `);
  if (!teamDeptVisibilityType[0]?.exists) {
    console.log('Creating TeamDepartmentVisibility enum...');
    await prisma.$executeRawUnsafe(`
      CREATE TYPE "TeamDepartmentVisibility" AS ENUM ('FULL', 'HEADS_ONLY')
    `);
  }

  const teamDeptTable = await prisma.$queryRawUnsafe<{ exists: boolean }[]>(`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = 'UserTeamDepartment'
    ) AS "exists"
  `);
  if (!teamDeptTable[0]?.exists) {
    console.log('Creating UserTeamDepartment table...');
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "UserTeamDepartment" (
        "userId" TEXT NOT NULL,
        "departmentId" TEXT NOT NULL,
        "visibility" "TeamDepartmentVisibility" NOT NULL DEFAULT 'FULL',
        CONSTRAINT "UserTeamDepartment_pkey" PRIMARY KEY ("userId","departmentId"),
        CONSTRAINT "UserTeamDepartment_userId_fkey"
          FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "UserTeamDepartment_departmentId_fkey"
          FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);
  }

  const todoEnumValue = await prisma.$queryRawUnsafe<{ exists: boolean }[]>(`
    SELECT EXISTS (
      SELECT 1
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'TaskStatus' AND e.enumlabel = 'TODO'
    ) AS "exists"
  `);
  if (!todoEnumValue[0]?.exists) {
    console.log('Adding TaskStatus.TODO enum value...');
    await prisma.$executeRawUnsafe(`ALTER TYPE "TaskStatus" ADD VALUE 'TODO'`);
  }

  if (!(await columnExists('Attachment', 'commentId'))) {
    console.log('Adding Attachment.commentId column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Attachment" ADD COLUMN "commentId" TEXT
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "Attachment_commentId_idx" ON "Attachment"("commentId")
    `);
    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "Attachment"
          ADD CONSTRAINT "Attachment_commentId_fkey"
          FOREIGN KEY ("commentId") REFERENCES "Comment"("id")
          ON DELETE CASCADE ON UPDATE CASCADE;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
  }

  if (!(await columnExists('User', 'canMultiAssign'))) {
    console.log('Adding User.canMultiAssign column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "User" ADD COLUMN "canMultiAssign" BOOLEAN NOT NULL DEFAULT false
    `);
  }

  if (!(await columnExists('User', 'isActive'))) {
    console.log('Adding User.isActive column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "User" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true
    `);
  }

  if (!(await columnExists('Department', 'slackChannelId'))) {
    console.log('Adding Department.slackChannelId column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Department" ADD COLUMN "slackChannelId" TEXT NOT NULL DEFAULT ''
    `);
  }

  if (!(await columnExists('Department', 'slackListId'))) {
    console.log('Adding Department.slackListId column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Department" ADD COLUMN "slackListId" TEXT NOT NULL DEFAULT ''
    `);
  }

  if (!(await columnExists('Department', 'forBuyerSlackRouting'))) {
    console.log('Adding Department.forBuyerSlackRouting column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Department" ADD COLUMN "forBuyerSlackRouting" BOOLEAN NOT NULL DEFAULT false
    `);
  }

  if (!(await columnExists('User', 'isTechLead'))) {
    console.log('Adding User.isTechLead column...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "User" ADD COLUMN "isTechLead" BOOLEAN NOT NULL DEFAULT false
    `);
  }

  const taskDeptTable = await prisma.$queryRawUnsafe<{ exists: boolean }[]>(`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = 'UserTaskDepartment'
    ) AS "exists"
  `);
  if (!taskDeptTable[0]?.exists) {
    console.log('Creating UserTaskDepartment table...');
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "UserTaskDepartment" (
        "userId" TEXT NOT NULL,
        "departmentId" TEXT NOT NULL,
        CONSTRAINT "UserTaskDepartment_pkey" PRIMARY KEY ("userId","departmentId"),
        CONSTRAINT "UserTaskDepartment_userId_fkey"
          FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "UserTaskDepartment_departmentId_fkey"
          FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);
  }

  const taskAssigneeExists = await prisma.$queryRawUnsafe<{ exists: boolean }[]>(`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'TaskAssignee'
    ) AS "exists"
  `);
  if (!taskAssigneeExists[0]?.exists) {
    console.log('Creating TaskAssignee table...');
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "TaskAssignee" (
        "taskId" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        CONSTRAINT "TaskAssignee_pkey" PRIMARY KEY ("taskId","userId"),
        CONSTRAINT "TaskAssignee_taskId_fkey"
          FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "TaskAssignee_userId_fkey"
          FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "TaskAssignee_userId_idx" ON "TaskAssignee"("userId")
    `);
  }

  console.log('Backfilling TaskAssignee from Task.assigneeId...');
  await prisma.$executeRawUnsafe(`
    INSERT INTO "TaskAssignee" ("taskId", "userId")
    SELECT t."id", t."assigneeId"
    FROM "Task" t
    WHERE t."assigneeId" IS NOT NULL
    ON CONFLICT DO NOTHING
  `);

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
