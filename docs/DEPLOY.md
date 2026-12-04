# Deployment Guide

Workflow: **develop locally → push to GitHub → pull & rebuild on Ubuntu**.

This project runs in production with **Docker Compose** (PostgreSQL + Next.js app).

---

## 0. Prerequisites

### On your development machine (Windows)

- Git
- GitHub account
- (Optional) [GitHub CLI](https://cli.github.com/) `gh`

### On the Ubuntu server

- Docker Engine + Docker Compose plugin
- Git
- SSH access
- Outbound HTTPS to GitHub

Install Docker on Ubuntu (once):

```bash
sudo apt update
sudo apt install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo usermod -aG docker "$USER"
# Log out and back in so the docker group applies
```

---

## 1. First push to GitHub

Run these steps on the development machine from the project root (`task_manager/`).

### 1.1 Initialize Git (if not already)

```powershell
cd d:\009_tfco\task_manager
git init
git branch -M main
```

### 1.2 Verify secrets are not tracked

Confirm `.gitignore` excludes:

- `.env`, `.env.local`, `nextjs_space/.env*`
- `node_modules/`, `.next/`, `.pgdata/`, `nextjs_space/data/uploads/`

Never commit real secrets. Use `.env.example` (root) and `nextjs_space/.env.example` as templates only.

### 1.3 Create the first commit

```powershell
git add .
git status
git commit -m "Initial commit: silence TaskFlow ready for production deploy"
```

### 1.4 Create a GitHub repository and push

**Option A — GitHub CLI**

```powershell
gh auth login
gh repo create task_manager --private --source=. --remote=origin --push
```

Adjust the repo name / visibility (`--public`) as needed.

**Option B — GitHub website**

1. Create an empty repository on GitHub (no README / .gitignore).
2. Then:

```powershell
git remote add origin https://github.com/YOUR_ORG/YOUR_REPO.git
git push -u origin main
```

Use SSH if preferred:

```powershell
git remote add origin git@github.com:YOUR_ORG/YOUR_REPO.git
git push -u origin main
```

---

## 2. First deploy on Ubuntu

### 2.1 Clone the repository

```bash
sudo mkdir -p /opt/taskflow
sudo chown "$USER":"$USER" /opt/taskflow
cd /opt/taskflow
git clone https://github.com/YOUR_ORG/YOUR_REPO.git .
# or: git clone git@github.com:YOUR_ORG/YOUR_REPO.git .
```

For a **private** repo, use a deploy key or a personal access token (PAT) with `repo` scope.

### 2.2 Create production `.env`

```bash
cp .env.example .env
nano .env
```

Set at least:

| Variable | Notes |
|----------|--------|
| `NEXTAUTH_SECRET` | `openssl rand -base64 32` |
| `AUTH_SECRET` | Same value as `NEXTAUTH_SECRET` |
| `NEXTAUTH_URL` | Public URL, e.g. `https://tasks.example.com` |
| `POSTGRES_PASSWORD` | Strong password (update before go-live) |
| `SLACK_BOT_TOKEN` | Optional |
| AWS_* | Optional (empty = local uploads volume) |

### 2.3 Start the stack

```bash
chmod +x scripts/deploy.sh
docker compose up -d --build
```

The Docker image build uses placeholder `DATABASE_URL` / auth secrets only for Next.js compile time. Runtime values come from the root `.env` via Compose.

### 2.4 Initialize the database (first time only)

```bash
docker compose exec app npx prisma db push
docker compose exec -e ALLOW_SEED=1 app npx prisma db seed
```

Seed creates test accounts with known passwords (see README). Change or remove them in production. Outside the local dev database the seed runs only with `ALLOW_SEED=1` and only while the database has no users, so a repeated run cannot reset real passwords.

### 2.5 Open the app

- Direct: `http://SERVER_IP:3000`
- With reverse proxy (recommended): point Nginx/Caddy to `127.0.0.1:3000` and set `NEXTAUTH_URL` to the HTTPS domain, then recreate the app container:

```bash
docker compose up -d app
```

---

## 3. Everyday update workflow

### On the development machine

```powershell
git add .
git commit -m "Describe why this change exists"
git push origin main
```

### On the Ubuntu server

```bash
cd /opt/taskflow
./scripts/deploy.sh
```

What `scripts/deploy.sh` does:

1. `git fetch` + `git pull --ff-only` on `main` (override with `DEPLOY_BRANCH=...`)
2. `docker compose up -d --build`
3. `prisma db push` (applies schema changes)

Manual equivalent:

```bash
cd /opt/taskflow
git pull --ff-only origin main
docker compose up -d --build
docker compose exec -T app npx prisma db push
```

---

## 4. Useful server commands

```bash
# Status
docker compose ps

# App logs
docker compose logs -f app

# Restart without rebuild
docker compose restart app

# Shell inside the app container
docker compose exec app sh
```

---

## 5. Security checklist

- [ ] Strong `NEXTAUTH_SECRET` / `AUTH_SECRET`
- [ ] Strong `POSTGRES_PASSWORD` (Postgres is not published to the host by default)
- [ ] `NEXTAUTH_URL` matches the real public URL (HTTPS in production)
- [ ] Firewall: allow 22 (SSH), 80/443; do **not** expose 5432
- [ ] Prefer HTTPS reverse proxy (Nginx / Caddy) in front of port 3000
- [ ] Private GitHub repo + deploy key or limited PAT
- [ ] Do not commit `.env` or local DB data

---

## 6. Troubleshooting

| Problem | What to do |
|---------|------------|
| `Set NEXTAUTH_SECRET in .env` | Create root `.env` from `.env.example` |
| Auth / redirect loops | `NEXTAUTH_URL` must match the URL users open |
| `git pull` rejected (non-ff) | Do not force-push production; fix on laptop, push again, then pull |
| Schema drift after pull | `docker compose exec app npx prisma db push` |
| Build dies with `EOF` / dockerd restart on ~1 GB VPS | Free RAM: stop app (`docker compose stop app`), finish `docker builder prune -f`, pull latest (Dockerfile caps Node heap), then `docker compose up -d --build`. Do **not** use `down -v` (wipes DB). Ensure 2 GB+ swap. |
| Uploads missing after recreate | Local files live in Docker volume `taskflow_uploads` |
| Private clone auth fails | Add deploy key or use HTTPS + PAT |

---

## Related docs

- Local development: [README.md](../README.md)
- Slack bot: [SLACK.md](SLACK.md)
- Task permissions: [TASK_ACCESS.md](TASK_ACCESS.md)
