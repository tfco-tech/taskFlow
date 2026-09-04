import { config } from 'dotenv';
import path from 'path';
import { execSync } from 'child_process';
import net from 'net';

config({ path: path.resolve(process.cwd(), '.env.local'), override: true });

function waitForPort(port: number, timeoutMs = 60_000): Promise<void> {
  const startedAt = Date.now();

  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.createConnection({ host: '127.0.0.1', port });

      socket.once('connect', () => {
        socket.end();
        resolve();
      });

      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(`PostgreSQL did not start on port ${port} within ${timeoutMs}ms`));
          return;
        }
        setTimeout(attempt, 500);
      });
    };

    attempt();
  });
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is missing. Create nextjs_space/.env.local first.');
  }

  console.log('Waiting for PostgreSQL on 127.0.0.1:5433...');
  await waitForPort(5433);

  const prismaEnv = { ...process.env };
  if (!prismaEnv.DATABASE_URL?.includes('127.0.0.1:5433')) {
    throw new Error(
      'Expected local DATABASE_URL in .env.local (127.0.0.1:5433). Check nextjs_space/.env.local.'
    );
  }

  console.log('Applying database schema...');
  execSync('tsx scripts/migrate-user-fields.ts', { stdio: 'inherit', env: prismaEnv });

  console.log('Seeding database...');
  execSync('npx prisma db seed', { stdio: 'inherit', env: prismaEnv });

  console.log('\nLocal database is ready.');
  console.log('Login: admin / admin123 (email: admin@test.com)\n');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
