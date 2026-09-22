# syntax=docker/dockerfile:1

FROM node:22-alpine AS deps
WORKDIR /app
COPY nextjs_space/package.json nextjs_space/package-lock.json* ./
RUN npm ci --legacy-peer-deps

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY nextjs_space/ .
RUN npx prisma generate
# Placeholders only for Next.js build-time page data collection (runtime uses compose env)
ENV DATABASE_URL="postgresql://taskflow:taskflow@localhost:5432/taskflow?schema=public"
ENV NEXTAUTH_SECRET="build-time-placeholder"
ENV AUTH_SECRET="build-time-placeholder"
ENV NEXTAUTH_URL="http://localhost:3000"
# Cap Node heap so `next build` survives ~1 GB VPS (uses swap instead of OOM-killing dockerd).
ENV NODE_OPTIONS="--max-old-space-size=768"
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs \
  && mkdir -p /app/data/uploads \
  && chown -R nextjs:nodejs /app/data

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next ./.next
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /app/package.json ./package.json
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/scripts ./scripts

USER nextjs
EXPOSE 3000

CMD ["npm", "run", "start"]
