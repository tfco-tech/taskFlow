---
name: prisma-change
description: Change the Prisma schema of TaskFlow safely - edit schema.prisma, apply it to the local embedded PostgreSQL with db push, regenerate the client, and update seed, docs and production notes. Use when adding or changing a model, field, enum or relation.
disable-model-invocation: true
argument-hint: "<what to change in the schema>"
---

# Prisma schema change

Requested change: $ARGUMENTS

This project has **no Prisma migrations**. The schema is applied with `prisma db push` locally (through `npm run db:migrate`) and on the server (`scripts/deploy.sh`). Work from `nextjs_space/`.

## Steps

1. **Read first.** Open `prisma/schema.prisma` and every model the change touches. Find the code that uses them: `grep` for the model name in `app/api`, `lib`, `scripts/seed.ts`, `scripts/safe-seed.ts`.
2. **Decide if `db push` is safe.** It applies destructive changes without a migration. Stop and ask the user before:
   - dropping or renaming a column or table (a rename is a drop plus an add, and the data is lost);
   - adding a required field without `@default` to a table that has rows;
   - adding `@unique` to a column that may hold duplicates;
   - changing a field's type or removing an enum value that rows still use.
   For these, add an idempotent raw-SQL backfill step to `scripts/migrate-user-fields.ts` **before** its `prisma db push` call (it already uses `columnExists` guards; follow that style), so production keeps its data too.
3. **Edit** `prisma/schema.prisma`, then run `npx prisma format` and `npx prisma validate`.
4. **Stop the dev server** if it runs (it locks the query engine on Windows → `EPERM` on generate). Embedded PostgreSQL (`npm run db:start`, port 5433) must keep running.
5. **Apply locally:** `npm run db:migrate`. If `prisma generate` still fails with `EPERM`, ask the user to stop `npm run dev`, then run `npx prisma generate`.
6. **Update the code:** API routes, `lib/types.ts`, access helpers in `lib/*-access.ts` if visibility depends on the new field, seed scripts, and UI strings in all three `messages/*.json`.
7. **Type-check:** `npx tsc --noEmit -p .`; add no new errors.
8. **Docs:** update `README.md` (feature catalogue) and, if access rules changed, `docs/TASK_ACCESS.md` / `docs/OFFER_REQUESTS.md`.
9. **Report** to the user: the schema diff, whether `db push` on production is data-safe, and any manual step needed on the server after `./scripts/deploy.sh`.
