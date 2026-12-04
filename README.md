# silence | TaskFlow — Task Manager

MVP task manager for an arbitrage team (**silence | TaskFlow**). Multilingual UI (UA / RU / EN) with a production-grade design system: slate-blue accent, light/dark themes, mobile drawer navigation, and semantic design tokens.

## Tech Stack

- **Next.js 16** (App Router) + React 19 + TypeScript
- **Auth.js v5** (Credentials + JWT)
- **Prisma** + PostgreSQL
- **Tailwind CSS** + hand-tuned shadcn/ui primitives
- **AWS S3** for file attachments (optional)

## UI / Design System

- Tokens in `nextjs_space/app/globals.css` (surfaces, semantic colors, type scale, spacing, elevation, motion)
- Tailwind mapping in `nextjs_space/tailwind.config.ts`
- Status/priority colors via CSS variables (`lib/constants.ts`) — no purple/indigo gradients
- Light + dark mode (`next-themes`, system preference + sidebar toggle)
- Mobile-first app shell: sticky top bar + slide-out sidebar drawer below `lg`
- Shared `PageHeader`, skip-to-content link, `prefers-reduced-motion` support
- Dialogs cap to the visual viewport (`max-h` + `dvh`) with scroll; create-task popup keeps a sticky header/actions and scrolls the form body on small screens
- Main content area uses full width (without max-width container restriction)
- Lucide icons only; loading skeletons and contextual empty states on data views
- TypeScript `tsc --noEmit` clean (Prisma client, i18n Messages, live SSE typing)
- Task routing: pick a department **or** «All department heads» (unclaimed pool until a HEAD claims it)

## Project Structure

```
task_manager/
├── docs/
│   ├── DEPLOY.md           # GitHub push + Ubuntu production deploy
│   ├── TASK_ACCESS.md      # Task visibility & permissions by role
│   ├── SLACK.md            # Slack DM notifications setup
│   ├── BUYERS_SLACK_ROUTING.md  # TaskFlow API for Domain Checker → Slack
│   ├── DOMAIN_CHECKER_BOT_TZ.md # Dry TZ to implement in Telegram domain bot
│   └── NEWS_MARKDOWN.md    # WYSIWYG news body editor
├── .env.example            # Production secrets template (copy to .env on server)
├── docker-compose.yml      # Production stack (PostgreSQL + app)
├── Dockerfile              # Production app image
├── scripts/
│   ├── deploy.sh           # Server: git pull + rebuild + prisma db push
│   └── start-local.ps1     # Local dev quick guide (Windows)
├── .pgdata/                # Embedded PostgreSQL data (local, gitignored)
└── nextjs_space/           # Next.js application
    ├── .env.local          # Local overrides (gitignored, created from .env.example)
    ├── app/                # Pages and API routes
    ├── components/         # UI components
    ├── lib/                # Prisma, S3, constants
    ├── scripts/            # DB start, setup, seed
    └── prisma/schema.prisma
```

## Local Development (Windows, no Docker)

The project uses an embedded PostgreSQL server on **port 5433** (port 5432 is often taken by a system PostgreSQL install).

### 1. Install dependencies

```powershell
cd nextjs_space
npm install --legacy-peer-deps
```

### 2. Configure environment

`.env.local` is already configured for local development. To recreate:

```powershell
copy .env.example .env.local
```

Local settings use:

```
DATABASE_URL=postgresql://taskflow:taskflow@127.0.0.1:5433/taskflow?schema=public
```

> `.env.local` overrides the remote `DATABASE_URL` from `.env`. The app loads it automatically.

### 3. Start PostgreSQL (Terminal 1)

```powershell
cd nextjs_space
npm run db:start
```

Keep this terminal open. Data is stored in `../.pgdata/`.

### 4. Initialize database (first time only, Terminal 2)

```powershell
cd nextjs_space
npm run db:setup
```

This applies the Prisma schema and seeds test data.

### 5. Start the app (Terminal 2)

```powershell
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

Quick reference: `powershell scripts/start-local.ps1`

## Test Accounts (after seed)

| Login | Email | Password | Role |
|-------|-------|----------|------|
| admin | admin@test.com | admin123 | ADMIN |
| head1 | head1@test.com | head123 | HEAD (Медіабаїнг) |
| head2 | head2@test.com | head123 | HEAD (Креатив) |
| emp1 … emp4 | emp1@test.com … | emp123 | EMPLOYEE |

If a department has no head or no employee, `npm run db:ensure-staff` creates them (password `head123` / `emp123`). Extra accounts currently in the local DB:

| Login | Password | Role |
|-------|----------|------|
| maintech | (existing) | HEAD (Технічний відділ) |
| emp_tekhnichnyyviddi | emp123 | EMPLOYEE (Технічний відділ) |
| head_farmviddil | head123 | HEAD (Фарм відділ) |
| emp_farmviddil | emp123 | EMPLOYEE (Фарм відділ) |
| head_finansovyyviddil | head123 | HEAD (Фінансовий відділ) |
| emp_finansovyyviddil | emp123 | EMPLOYEE (Фінансовий відділ) |

Sign in with **login** + password (not email).

## Roles

- **ADMIN** — full access, manage departments, users, all tasks, **news**; sees **logins and stored passwords** in Users panel
- **Super admin** (`isSuperAdmin`) — admin-level access without changing role; in org chart stays in hierarchy by role; on **Tasks** page can filter to own department when assigned to one. **Task create/edit/delete/assign** — same as ADMIN (not employee request flow). Can manage **news**.
- **HEAD** — department tasks, cross-department tasks, assign executors; can **create / edit / delete department news** (same as admin for `/news`)
- **EMPLOYEE** — assigned tasks, status updates, comments; **can create task requests** routed to department head; **full control over tasks they created** (edit, status, files, delete)

User deletion (ADMIN / super admin): removes linked tasks created by the user, their comments, clears department head / assignee references. Cannot delete your own account.

Passwords are stored in `passwordPlain` when set by admin (for internal team use). Auto-generate available in user form. New users require **login**, **email**, **Telegram**, **Slack ID**, and **Slack name** (`@handle`). Authentication uses **login**, not email. On the **Team** org chart, **Slack name** is shown instead of email. Each user has an **Active / Inactive** status (`User.isActive`, default Active) set in Users settings and shown as a badge on the Team org chart. One user may be marked **Lead tech specialist** (`User.isTechLead`, star in UI) — their Slack ID is exposed to external bots as the recipient for all product malfunctions.

Departments store an optional **Slack channel ID** (`Department.slackChannelId`), **Slack List ID** (`Department.slackListId`, `F…`), and a flag **For buyer Slack routing** (`Department.forBuyerSlackRouting`). These fields are editable/visible only on the **Departments** page for **ADMIN / super admin**; the departments API omits them for other roles. Domain Checker **POST**s alerts to `POST /api/v1/slack/domain-alerts`; TaskFlow resolves the buyer by `sub3` (login) among users in flagged departments and sends a **DM** plus a **new Slack List row** (columns keyed `date_time`, `domain`, `campaign_id`, `account_id`, `sub3`, `buyer`, `detail`; `check.detail` codes are humanized in Russian in both DM and List) — or tech-lead DM if buyer unknown — via **`SLACK_BOT_TOKEN`** (silence | TaskFlow). Channel chat posts are not used for these alerts. Auth: `BUYERS_SLACK_ROUTING_TOKEN`. See **[docs/BUYERS_SLACK_ROUTING.md](docs/BUYERS_SLACK_ROUTING.md)**. Dry TZ for the Telegram bot codebase: **[docs/DOMAIN_CHECKER_BOT_TZ.md](docs/DOMAIN_CHECKER_BOT_TZ.md)**.

After schema changes, run `npm run db:migrate` (stop dev server first if `prisma generate` fails on Windows).

Detailed access rules (visibility, filters, permissions, cross-department flow): **[docs/TASK_ACCESS.md](docs/TASK_ACCESS.md)**

## Key Features

- Task statuses: NEW (default for new tasks), **TODO** («Зробити» — parked outside the main flow), IN_PROGRESS, REVIEW, DONE, REJECTED, PROBLEM
- Priorities: LOW, MEDIUM, HIGH, CRITICAL
- **Public task ID** — sequential `#N` (Prisma `Task.number`) shown on cards, task detail, in-app notifications, and Slack DMs. Internal URL still uses cuid (`/tasks/{id}`).
- Cross-department task routing (HEAD and EMPLOYEE can target any department)
- **Subtasks inherit the parent task assignee** (and stay in sync when the parent assignee changes)
- List and Kanban views on **Tasks** (`/tasks`), including **My tasks** (`scope=assigned`) and **Created by me** (`scope=created`) filters for all roles (separate `/my-tasks` nav item removed; URL redirects to assigned). Filters also include **status**, **priority**, and **assignee**. Kanban has a first **To Do / «Зробити»** column for parking tasks outside the standard flow; new tasks still land in **New**. The **Done** column is **collapsed by default** (compact chips + count; toggle to expand). Task cards use a **solid priority-colored left strip** and **gradient priority chips** (green → blue → orange → red). Primary fields (priority, status, title, description) stay visible; **assignee, deadline, creation time, department** are collapsed by default and expand via a **Details** toggle in a compact **2-column** layout with smaller type. Task detail page uses compact section headers and denser subtasks / discussion / attachments / sidebar meta.
- **Task search** covers title, description, and `#number`. **Deadline filter** (overdue / due today), with overdue and due-today chips on task cards.
- **Deadline reminders** — a production-only job (`instrumentation.ts`, every 5 min) sends one in-app + Slack reminder to assignees (or the creator if unassigned): 2 hours before a timed deadline, or at 09:00 Kyiv on the day of a date-only one. Changing the deadline re-arms it (`Task.deadlineReminderSentAt`).
- **Dashboard departments block** — visible only to ADMIN / super admin
- **Server status** (`/system`, API `GET /api/admin/system-health`) — ADMIN / super admin only. Live view (15 s polling) of CPU load, memory, swap, disk, app uptime, SSE connections, and checks for PostgreSQL, Prisma schema drift, file storage, Slack token, and required env vars. Metrics are current values only; no history is stored.
- **Team org chart** — visual user hierarchy by department (`/team`). Per-user **Team access** in Users settings: **No access**, **Limited** (own department full structure + optional **show administrators** + extra departments with **full structure** or **heads only**), or **Full organization** (`User.teamAccess`, `User.teamShowAdmins`, `UserTeamDepartment`). ADMIN / super admin always see the full chart. After changing the base access level, the user must sign in again.
- **Task department grants** — in Users settings, grant view access to tasks of selected departments (`UserTaskDepartment`). The user sees those departments’ tasks (executing + origin) in the list and detail without claim/manage rights. Intended for project managers overseeing allowed departments. Separate from Team org-chart grants.
- Comments and S3 file attachments (**upload files when creating a task**; **images and video preview inline** on tasks). Comments can also include **image/video/file attachments**. Several files of different formats can be added at once, via the file picker or **drag-and-drop** from the computer (task attachments, comments, create-task dialog). Screenshots can be pasted with **Ctrl+V** into a comment or the create-task dialog. A failed file does not stop the others; the error toast names it. Allowed: images, video, audio, text, office documents, archives (zip, rar, 7z, tar, gz), json/xml/csv, patch/diff/gpatch. Upload limit: **100 MB** per file; files are sent in 768 KB chunks (`/api/upload/chunk`), so a reverse proxy body limit (nginx default 1 MB) does not reject videos with HTTP 413; inline video preview: mp4, webm, mov, ogg. Without `AWS_BUCKET_NAME`, files are stored locally in `nextjs_space/data/uploads/`.
- **@login mentions** in comment text and task description (autocomplete shows name + login). Mentioned users get a dedicated **MENTION** in-app (and Slack) notification without duplicating the regular comment/update alert.
- **Multiple assignees** — admins always can pick several executors; other users need the per-user flag **«Multiple assignees»** (`canMultiAssign`) in Users. Each assignee sees the task in «My tasks», can update status/files, and gets notifications. Subtasks inherit the full assignee set. Existing `assigneeId` is kept in sync as the first executor (additive `TaskAssignee` table).
- **In-app notifications** — bell in the sidebar; stakeholders (creator, assignee, executing/origin department heads) get alerts on status changes, edits, assignment, comments, attachments, mentions, create/delete. Actor is never notified about their own action.
- **Slack notifications** — the same events are sent as structured DMs to each recipient’s **Slack ID** via `SLACK_BOT_TOKEN` (see [docs/SLACK.md](docs/SLACK.md)). Without the token, Slack is skipped. Default bot display name: **silence | TaskFlow**. Message labels are in **English** and always include department, status, and priority (emoji only on titles/labels). In the Slack app settings enable **App Home → Messages Tab** (otherwise API returns `messages_tab_disabled`). Each user needs a real Slack member ID (`U…`), not a placeholder.
- **Team products** — **ADMIN / super admin** manage apps at `/products` (title, URL, description, icon, order, visibility, department restrictions; empty = all departments). Everyone else only sees the **Ecosystem** list in the sidebar (with an info icon for descriptions). After adding Prisma models, stop `npm run dev` and run `npx prisma generate` if Windows locks the query engine.
- **Department news** — left sidebar **News** (`/news`) for all roles. **ADMIN / super admin / HEAD** create and manage announcements with required department targeting, optional expiry, and an **urgent** flag. Body uses a **WYSIWYG editor** (no raw markup in the field; see **[docs/NEWS_MARKDOWN.md](docs/NEWS_MARKDOWN.md)**). Unread active news open in a popup once per browser session after login; urgent items keep resurfacing on their interval. Unread count badge on the sidebar link. Live SSE topic: `news`.
- Brand mark in UI: **silence | TaskFlow** (sidebar, login).
- **No public self-registration** — `/signup` redirects to login; `POST /api/signup` returns 403. New users are created only by **ADMIN / super admin** in the Users panel (`POST /api/users`).
- **Live updates (SSE)** — `/api/live` pushes events so notifications, task lists, task details, dashboard stats, users, departments, org chart, products, and news refresh online without reloading the page (also refreshes on window focus).
- **Deadline** — displayed as `DD.MM.YYYY`, or `DD.MM.YYYY HH:mm` when a time is set (Europe/Kyiv). Entry uses a **calendar picker** (`DeadlineInput`: month/year dropdowns, day grid, quick presets, **optional hour/minute** selects with 15-minute steps, clear). Date-only values stay UTC midnight; timed values are stored from **Europe/Kyiv** wall clock. Helpers in `lib/date-format.ts` and `DeadlineDate`. **Creation / activity times** use `DD/MM/YY, h:mm AM/PM` in **Europe/Kyiv (GMT+3 with DST)** via `formatDateTime` / `SafeDate` (e.g. `14/09/26, 9:08 AM`).
- REST API under `/api/` (mobile-ready)

## Internationalization (i18n)

The UI supports **3 languages**: Ukrainian (UA, default), Russian (RU), and English (EN).

- Translation files: `nextjs_space/messages/{ua,ru,en}.json`
- Context: `context/locale-context.tsx` — `useTranslation()` hook
- Language switcher: sidebar (authenticated) and login page
- Selected language is saved in `localStorage` (`taskflow_locale`)

To add or edit translations, update the JSON files under `messages/`. Use `t('key.path')` in components.

## NPM Scripts (`nextjs_space/`)

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Next.js dev server |
| `npm run db:start` | Start embedded PostgreSQL (port 5433) |
| `npm run db:setup` | Apply schema + seed (requires running DB) |
| `npm run db:ensure-staff` | Create a HEAD and one EMPLOYEE for any department that is missing them |
| `npm run build` | Production build |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint |

## Production Deployment (GitHub → Ubuntu)

Intended workflow:

1. Push changes to **GitHub** (`main`)
2. On the **Ubuntu** server: `git pull` + rebuild containers (`./scripts/deploy.sh`)

Full step-by-step guide (first GitHub push, first server setup, everyday updates, security checklist): **[docs/DEPLOY.md](docs/DEPLOY.md)**

Quick production start (after clone on the server):

```bash
cp .env.example .env   # set NEXTAUTH_SECRET, AUTH_SECRET, NEXTAUTH_URL, POSTGRES_PASSWORD
docker compose up -d --build
docker compose exec app npx prisma db push
docker compose exec -e ALLOW_SEED=1 app npx prisma db seed   # first deploy only, empty DB
```

App: `http://your-server:3000` (prefer HTTPS reverse proxy; set `NEXTAUTH_URL` accordingly).

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `NEXTAUTH_URL` | Yes | App URL (e.g. `http://localhost:3000`) |
| `NEXTAUTH_SECRET` | Yes | Auth.js secret |
| `AUTH_SECRET` | Yes | Same as NEXTAUTH_SECRET |
| `AWS_BUCKET_NAME` | No | S3 bucket for attachments |
| `AWS_FOLDER_PREFIX` | No | S3 key prefix |
| `AWS_REGION` | No | AWS region (default: us-east-1) |
| `SLACK_BOT_TOKEN` | No | Slack Bot OAuth token (`xoxb-…`) for DM notifications |
| `SLACK_BOT_NAME` | No | Display name in Slack messages (default: `silence | TaskFlow`) |
| `BUYERS_SLACK_ROUTING_TOKEN` | No* | Bearer for Domain Checker `POST /api/v1/slack/domain-alerts` (*required if domain alerts are used) |

## Troubleshooting

| Problem | Solution |
|---------|----------|
| Port 5433 in use | Set `PGPORT=5434` before `npm run db:start`, update `.env.local` |
| Login returns 500 | Ensure `npm run db:start` is running and `.env.local` exists |
| Prisma auth error | Restart dev server after changing `.env.local` |
| `EPERM` on prisma generate | Stop dev server, then run `npx prisma generate` |
| `activeAnimations` / framer-motion build error | Ensure `overrides` pin `motion-dom@12.23.12` and `motion-utils@12.23.6`, then reinstall |
