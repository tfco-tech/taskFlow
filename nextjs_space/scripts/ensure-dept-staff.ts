import { config } from 'dotenv';
import { resolve } from 'path';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

config({ path: resolve(process.cwd(), '.env') });
config({ path: resolve(process.cwd(), '.env.local'), override: true });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is missing');
}

console.log('Using DB:', databaseUrl.replace(/:[^:@/]+@/, ':***@'));

const prisma = new PrismaClient({
  datasources: { db: { url: databaseUrl.includes('?') ? `${databaseUrl}&connection_limit=3` : `${databaseUrl}?connection_limit=3` } },
});

function slugify(name: string): string {
  const map: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ye', ж: 'zh',
    з: 'z', и: 'y', і: 'i', ї: 'yi', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n',
    о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts',
    ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'yu', я: 'ya',
  };
  return name
    .toLowerCase()
    .split('')
    .map((c) => map[c] ?? (/[a-z0-9]/.test(c) ? c : ''))
    .join('')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 16) || 'dept';
}

async function uniqueLogin(base: string): Promise<string> {
  let login = base;
  let i = 1;
  while (await prisma.user.findUnique({ where: { login } })) {
    login = `${base}${i}`;
    i += 1;
  }
  return login;
}

async function uniqueEmail(baseLogin: string): Promise<string> {
  let email = `${baseLogin}@test.com`;
  let i = 1;
  while (await prisma.user.findUnique({ where: { email } })) {
    email = `${baseLogin}${i}@test.com`;
    i += 1;
  }
  return email;
}

async function main() {
  const departments = await prisma.department.findMany({
    include: {
      head: { select: { id: true, login: true } },
      employees: { select: { id: true, login: true, role: true } },
    },
    orderBy: { name: 'asc' },
  });

  console.log(`Found ${departments.length} department(s).\n`);

  const headPassword = 'head123';
  const empPassword = 'emp123';
  const headHash = bcrypt.hashSync(headPassword, 10);
  const empHash = bcrypt.hashSync(empPassword, 10);

  const created: Array<{ department: string; role: string; login: string; password: string }> = [];

  for (const dept of departments) {
    const slug = slugify(dept.name);
    const hasHead =
      !!dept.headId ||
      dept.employees.some((e) => e.role === 'HEAD');
    const hasEmployee = dept.employees.some((e) => e.role === 'EMPLOYEE');

    console.log(`— ${dept.name}`);
    console.log(`  head: ${hasHead ? (dept.head?.login ?? 'yes') : 'MISSING'}`);
    console.log(`  employee: ${hasEmployee ? 'yes' : 'MISSING'}`);

    let headId = dept.headId;

    if (!hasHead) {
      const login = await uniqueLogin(`head_${slug}`);
      const email = await uniqueEmail(login);
      const head = await prisma.user.create({
        data: {
          login,
          email,
          name: `Керівник ${dept.name}`,
          telegram: `@${login}`,
          slackId: `U${login.toUpperCase().slice(0, 8)}`,
          slackName: `@${login}`,
          password: headHash,
          passwordPlain: headPassword,
          role: 'HEAD',
          departmentId: dept.id,
        },
      });
      headId = head.id;
      await prisma.department.update({
        where: { id: dept.id },
        data: { headId: head.id },
      });
      created.push({ department: dept.name, role: 'HEAD', login, password: headPassword });
      console.log(`  + created HEAD ${login}`);
    } else if (!dept.headId) {
      const headUser = dept.employees.find((e) => e.role === 'HEAD');
      if (headUser) {
        await prisma.department.update({
          where: { id: dept.id },
          data: { headId: headUser.id },
        });
        headId = headUser.id;
        console.log(`  ~ linked existing HEAD ${headUser.login} as department.headId`);
      }
    }

    if (!hasEmployee) {
      const login = await uniqueLogin(`emp_${slug}`);
      const email = await uniqueEmail(login);
      await prisma.user.create({
        data: {
          login,
          email,
          name: `Співробітник ${dept.name}`,
          telegram: `@${login}`,
          slackId: `U${login.toUpperCase().slice(0, 8)}`,
          slackName: `@${login}`,
          password: empHash,
          passwordPlain: empPassword,
          role: 'EMPLOYEE',
          departmentId: dept.id,
        },
      });
      created.push({ department: dept.name, role: 'EMPLOYEE', login, password: empPassword });
      console.log(`  + created EMPLOYEE ${login}`);
    }

    void headId;
    console.log('');
  }

  if (created.length === 0) {
    console.log('All departments already have a head and at least one employee. Nothing to create.');
  } else {
    console.log('Created users:');
    for (const u of created) {
      console.log(`  [${u.role}] ${u.login} / ${u.password}  (${u.department})`);
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
