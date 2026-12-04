import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

/**
 * The seed upserts test users with known passwords (admin/admin123, …) and would reset the
 * passwords of existing accounts with the same emails. Run it freely only on the local
 * embedded PostgreSQL (port 5433). Any other database needs ALLOW_SEED=1 and must have no users yet
 * (first deploy).
 */
async function assertSeedAllowed() {
  const raw = process.env.DATABASE_URL;
  let isLocal = false;
  if (raw) {
    try {
      const url = new URL(raw);
      isLocal = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && url.port === '5433';
    } catch {
      // unparsable URL: treat as not local
    }
  }
  if (isLocal) return;

  if (process.env.ALLOW_SEED !== '1') {
    throw new Error(
      'Seed refused: DATABASE_URL is not the local dev database (127.0.0.1:5433). ' +
        'The seed creates test accounts with known passwords. For the first deploy of an empty database run it with ALLOW_SEED=1.',
    );
  }
  const users = await prisma.user.count();
  if (users > 0) {
    throw new Error(
      `Seed refused: the database already has ${users} user(s); seeding would reset their passwords to the test ones.`,
    );
  }
}

async function main() {
  await assertSeedAllowed();

  const hash = (pw: string) => bcrypt.hashSync(pw, 10);
  const withPassword = (password: string) => ({ password: hash(password), passwordPlain: password });
  const contact = (telegram: string, slackId: string, slackName: string) => ({ telegram, slackId, slackName });
  const withLogin = (login: string) => ({ login });

  // Admin account requested by user
  const admin = await prisma.user.upsert({
    where: { email: 'admin@test.com' },
    update: { ...withPassword('admin123'), ...withLogin('admin'), slackName: '@admin' },
    create: {
      ...withLogin('admin'),
      email: 'admin@test.com',
      name: 'Адміністратор',
      ...contact('@admin', 'U00000002', '@admin'),
      ...withPassword('admin123'),
      role: 'ADMIN',
    },
  });

  // Department 1: Медіабаїнг
  const dept1 = await prisma.department.upsert({
    where: { name: 'Медіабаїнг' },
    update: {},
    create: { name: 'Медіабаїнг' },
  });

  // Department 2: Креатив
  const dept2 = await prisma.department.upsert({
    where: { name: 'Креатив' },
    update: {},
    create: { name: 'Креатив' },
  });

  // Head 1
  const head1 = await prisma.user.upsert({
    where: { email: 'head1@test.com' },
    update: { ...withPassword('head123'), ...withLogin('head1'), slackName: '@head1' },
    create: {
      ...withLogin('head1'),
      email: 'head1@test.com',
      name: 'Олександр Коваль',
      ...contact('@head1', 'U00000003', '@head1'),
      ...withPassword('head123'),
      role: 'HEAD',
      departmentId: dept1.id,
    },
  });

  // Head 2
  const head2 = await prisma.user.upsert({
    where: { email: 'head2@test.com' },
    update: { ...withPassword('head123'), ...withLogin('head2'), slackName: '@head2' },
    create: {
      ...withLogin('head2'),
      email: 'head2@test.com',
      name: 'Марія Шевченко',
      ...contact('@head2', 'U00000004', '@head2'),
      ...withPassword('head123'),
      role: 'HEAD',
      departmentId: dept2.id,
    },
  });

  // Set heads for departments
  await prisma.department.update({ where: { id: dept1.id }, data: { headId: head1.id } });
  await prisma.department.update({ where: { id: dept2.id }, data: { headId: head2.id } });

  // Employees dept1
  const emp1 = await prisma.user.upsert({
    where: { email: 'emp1@test.com' },
    update: { ...withPassword('emp123'), ...withLogin('emp1'), slackName: '@emp1' },
    create: {
      ...withLogin('emp1'),
      email: 'emp1@test.com',
      name: 'Іван Петренко',
      ...contact('@emp1', 'U00000005', '@emp1'),
      ...withPassword('emp123'),
      role: 'EMPLOYEE',
      departmentId: dept1.id,
    },
  });

  const emp2 = await prisma.user.upsert({
    where: { email: 'emp2@test.com' },
    update: { ...withPassword('emp123'), ...withLogin('emp2'), slackName: '@emp2' },
    create: {
      ...withLogin('emp2'),
      email: 'emp2@test.com',
      name: 'Олена Лисенко',
      ...contact('@emp2', 'U00000006', '@emp2'),
      ...withPassword('emp123'),
      role: 'EMPLOYEE',
      departmentId: dept1.id,
    },
  });

  // Employees dept2
  const emp3 = await prisma.user.upsert({
    where: { email: 'emp3@test.com' },
    update: { ...withPassword('emp123'), ...withLogin('emp3'), slackName: '@emp3' },
    create: {
      ...withLogin('emp3'),
      email: 'emp3@test.com',
      name: 'Дмитро Мельник',
      ...contact('@emp3', 'U00000007', '@emp3'),
      ...withPassword('emp123'),
      role: 'EMPLOYEE',
      departmentId: dept2.id,
    },
  });

  const emp4 = await prisma.user.upsert({
    where: { email: 'emp4@test.com' },
    update: { ...withPassword('emp123'), ...withLogin('emp4'), slackName: '@emp4' },
    create: {
      ...withLogin('emp4'),
      email: 'emp4@test.com',
      name: 'Анна Кравчук',
      ...contact('@emp4', 'U00000008', '@emp4'),
      ...withPassword('emp123'),
      role: 'EMPLOYEE',
      departmentId: dept2.id,
    },
  });

  // Tasks
  const task1 = await prisma.task.upsert({
    where: { id: 'seed-task-1' },
    update: {},
    create: {
      id: 'seed-task-1',
      title: 'Налаштувати Facebook Ads кампанію',
      description: 'Створити нову рекламну кампанію для нутра-оферу на GEO: US, UK',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      deadline: new Date('2026-09-15'),
      departmentId: dept1.id,
      assigneeId: emp1.id,
      creatorId: admin.id,
    },
  });

  await prisma.task.upsert({
    where: { id: 'seed-task-1-sub' },
    update: {},
    create: {
      id: 'seed-task-1-sub',
      title: 'Підготувати креативи для кампанії',
      description: 'Зробити 5 варіантів банерів та 3 відео',
      status: 'NEW',
      priority: 'HIGH',
      deadline: new Date('2026-09-10'),
      departmentId: dept2.id,
      assigneeId: emp3.id,
      creatorId: head1.id,
      parentId: task1.id,
    },
  });

  const task2 = await prisma.task.upsert({
    where: { id: 'seed-task-2' },
    update: {},
    create: {
      id: 'seed-task-2',
      title: 'Аналіз конкурентів',
      description: 'Проаналізувати основних конкурентів в ніші та підготувати звіт',
      status: 'REVIEW',
      priority: 'MEDIUM',
      deadline: new Date('2026-09-08'),
      departmentId: dept1.id,
      assigneeId: emp2.id,
      creatorId: admin.id,
    },
  });

  await prisma.task.upsert({
    where: { id: 'seed-task-3' },
    update: {},
    create: {
      id: 'seed-task-3',
      title: 'Оновити лендінг пейдж',
      description: 'Змінити дизайн лендінгу під новий офер',
      status: 'NEW',
      priority: 'CRITICAL',
      deadline: new Date('2026-09-05'),
      departmentId: dept2.id,
      assigneeId: emp4.id,
      creatorId: head2.id,
    },
  });

  await prisma.task.upsert({
    where: { id: 'seed-task-4' },
    update: {},
    create: {
      id: 'seed-task-4',
      title: 'Оптимізувати бюджет кампаній',
      description: 'Переглянути ROI по всіх кампаніях та перерозподілити бюджет',
      status: 'DONE',
      priority: 'LOW',
      departmentId: dept1.id,
      assigneeId: head1.id,
      creatorId: admin.id,
    },
  });

  // Comments
  await prisma.comment.upsert({
    where: { id: 'seed-comment-1' },
    update: {},
    create: {
      id: 'seed-comment-1',
      text: 'Кампанія запущена, потрібно слідкувати за метриками',
      taskId: task1.id,
      authorId: emp1.id,
    },
  });

  await prisma.comment.upsert({
    where: { id: 'seed-comment-2' },
    update: {},
    create: {
      id: 'seed-comment-2',
      text: 'Звіт готовий, перевірте будь ласка',
      taskId: task2.id,
      authorId: emp2.id,
    },
  });

  console.log('Seed completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
