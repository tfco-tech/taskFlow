# silence | TaskFlow

Task manager for an arbitrage team. The app lives in `nextjs_space/` (its own `CLAUDE.md` → `AGENTS.md`: this Next.js 16 differs from training data, read `nextjs_space/node_modules/next/dist/docs/` before writing Next-specific code).

Stack: Next.js 16 App Router, React 19, TypeScript, Auth.js v5 beta (Credentials + JWT), Prisma 6 + PostgreSQL, Tailwind + shadcn/Radix, TipTap. Run npm commands from `nextjs_space/`.

## Rules

- **Three locales, always.** Every UI string goes into `nextjs_space/messages/en.json`, `ru.json` and `ua.json` with the same key structure. A hook checks key parity after each edit. User-facing docs in `docs/` are in Ukrainian.
- **Access control goes through `lib/`.** Never write ad-hoc role checks in a route. Use `lib/task-access.ts` (`resolveTaskAccessUser`, `getTaskAccess`, `buildRoleTaskListFilter`), `lib/task-department-access.ts` (department grants), `lib/offer-access.ts`, `lib/team-access.ts`, `lib/admin-access.ts` (`hasAdminAccess` = ADMIN or `isSuperAdmin`). Department, role and permissions are refreshed from the DB, not trusted from the JWT. Full model: `docs/TASK_ACCESS.md`, offers: `docs/OFFER_REQUESTS.md`. When behaviour changes, update the doc in the same change.
- **Schema changes:** edit `prisma/schema.prisma`, stop `npm run dev` (on Windows it locks the Prisma query engine → `EPERM`), then `npm run db:migrate` (runs `scripts/migrate-user-fields.ts`: raw backfills + `prisma db push` + `prisma generate`). There are no Prisma migrations; production applies the schema with `prisma db push` in `scripts/deploy.sh`. Use `/prisma-change`.
- **Do not edit:** `.env`, `.env.local`, `package-lock.json` (install with `npm install --legacy-peer-deps`), `.pgdata/`, `*.tsbuildinfo`. A hook blocks these.
- **Keep README.md current** when a feature or role behaviour changes; it is the feature catalogue.

## Local dev (Windows)

1. `npm run db:start` — embedded PostgreSQL on port **5433** (data in `../.pgdata/`), keep it running.
2. `npm run db:setup` — first time only: schema + seed.
3. `npm run dev` — http://localhost:3000 (also the `taskflow-dev` config in `.claude/launch.json`).

The seed (`scripts/seed.ts`) runs only on the local database (port 5433); elsewhere it needs `ALLOW_SEED=1` and an empty `User` table. Never run it against production data. Seed logins (sign in by **login**, not email): `admin`/`admin123`, `head1`/`head123`, `emp1`/`emp123`; more in README.

## Checks

- Type check: `npx tsc --noEmit -p .` (~10 s). The tree has a few known errors (`components/app-sidebar.tsx`, `lib/domain-alerts.ts`, `app/api/news/alerts/route.ts`); do not add new ones. A Stop hook type-checks the files you changed.
- `npm run lint` is currently broken: `eslint-plugin-react-hooks` 7 needs zod v4, the project pins zod 3.23.
- No automated tests. Verify UI changes in the browser with the seed accounts for each role (ADMIN, HEAD, EMPLOYEE).

## Deploy

Push to `main` on GitHub (`tfco-tech/taskFlow`), then on the server `./scripts/deploy.sh` (git pull, docker compose rebuild, `prisma db push`). Details: `docs/DEPLOY.md`.
