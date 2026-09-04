import fs from 'fs';
import path from 'path';
import EmbeddedPostgres from 'embedded-postgres';

const DATA_DIR = path.resolve(process.cwd(), '..', '.pgdata');
const PORT = Number(process.env.PGPORT ?? 5433);
const USER = 'taskflow';
const PASSWORD = 'taskflow';
const DATABASE = 'taskflow';

function isClusterInitialised(databaseDir: string): boolean {
  return fs.existsSync(path.join(databaseDir, 'PG_VERSION'));
}

async function main() {
  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: USER,
    password: PASSWORD,
    port: PORT,
    persistent: true,
    authMethod: 'password',
    initdbFlags: ['--locale=C', '--encoding=UTF8'],
    postgresFlags: [],
    createPostgresUser: false,
    onLog: (message) => process.stdout.write(`${message}\n`),
    onError: (messageOrError) => {
      const text =
        messageOrError instanceof Error
          ? messageOrError.message
          : String(messageOrError);
      process.stderr.write(`${text}\n`);
    },
  });

  if (!isClusterInitialised(DATA_DIR)) {
    await pg.initialise();
  }

  await pg.start();

  try {
    await pg.createDatabase(DATABASE);
  } catch {
    // Database may already exist on subsequent runs.
  }

  const url = `postgresql://${USER}:${PASSWORD}@127.0.0.1:${PORT}/${DATABASE}?schema=public`;
  console.log('\n--- silence | TaskFlow local PostgreSQL ---');
  console.log(`Port:     ${PORT}`);
  console.log(`Database: ${DATABASE}`);
  console.log(`User:     ${USER}`);
  console.log(`URL:      ${url}`);
  console.log('Press Ctrl+C to stop.\n');

  const shutdown = async () => {
    console.log('\nStopping PostgreSQL...');
    await pg.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
