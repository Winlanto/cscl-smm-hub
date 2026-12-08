<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:user-agent-rules -->

## Project Rules (`cscl-smm-hub` v2.4)

Single Source of Truth: read `docs/ARCHITECTURE.md` before planning non-trivial changes. Do not invent features outside the current stage (YAGNI).

### 1. Stack & Anti-Legacy Rules

- **Stack:** Next.js 16 (App Router, React Compiler & Cache Components OFF), TypeScript 5+ (`strict`, `noUncheckedIndexedAccess`), PostgreSQL 17 + Prisma 7 (`@prisma/adapter-pg`), Cloudflare R2 (`@aws-sdk/client-s3`), Zod v4, `react-hook-form`, Tailwind CSS v4, Better Auth, Vitest.
- **Next.js 16:** Always `await params` and `await searchParams`. Never create `middleware.ts` (use `src/proxy.ts`).
- **Prisma 7:** Import client/types strictly via `src/lib/db.ts` or `src/generated/prisma` (never raw `@prisma/client`). Use `.take()`/`.skip()` (not Prisma 8 `.limit()`/`.offset()`). Only query models/fields currently present in `prisma/schema.prisma`.
- **Zod v4:** Validate all external inputs, env vars, and API payloads with Zod v4. Use top-level validators like `z.url()` (not `z.string().url()`) and `error.issues` (not `error.errors`).
- **Forbidden:** Never install packages or change approved contracts without explicit approval. Never add Redis, BullMQ, Express, Axios, Pino, Winston, or MIT license headers (repo is Source-Available / `UNLICENSED`).

### 2. Directory Boundaries (Agent vs Manual Core)

- **Agent-safe (Routine):** `src/components/**`, UI pages/forms, routine CRUD & Zod schemas in `src/modules/posts/**`, unit tests when requested.
- **Manual-only (Critical Core — DO NOT modify unless explicitly instructed):** `prisma/**`, `src/lib/**`, `src/proxy.ts`, `src/config/env.ts`, `src/services/**`, `src/modules/scheduler/**`.

### 3. Engineering & Security Invariants

- **Zero `any` Policy:** Never use `any`, `@ts-ignore`, `@ts-expect-error`, or `as unknown as`.
- **Zero Secrets:** Never hardcode tokens, webhooks, channel IDs, or emails; never read or print `.env`. Read env vars strictly via `src/config/env.ts`.
- **Server/Client Boundary:** Never import server modules, Prisma, or `src/config/env.ts` inside `"use client"` files.
- **Server Actions & Auth:** Validate all inputs with Zod v4, enforce server-side session and `ALLOWED_USERS_WHITELIST` checks (Stage 4+, once `src/lib/auth.ts` is active), and return typed `{ success: true; data } | { success: false; error }` without leaking raw DB errors.
- **Reliability & Time:** Store/process all DB dates in UTC. External API calls must use `AbortSignal.timeout(10000)` and `Promise.allSettled()`.
- **Media:** 0–1 image per post (`image/png` or `image/jpeg`, 1 B–5 MB, no WebP/SVG). Upload via client Presigned URLs (never proxy `Buffer` through Next.js); render R2 CDN previews with plain `<img>` (no `next/image`).

### 4. Platform Limits (Zod & UI Validators)

- `DISCORD: 2000` | `SITE: 2000` | `TELEGRAM: 4096 (1024 with media)` | `TWITTER: 280` | `FACEIT: 340 chars & max 3 lines`

### 5. UI & Styling (CSCL Brand)

- Never edit `src/app/cscl.css`. Use semantic Tailwind v4 tokens from `src/app/globals.css` (`bg-background`, `bg-surface`, `border-border`, `text-foreground`, `text-muted`, `text-primary`, `text-success`, `text-warning`, `text-danger`); no hardcoded HEX colors.
- Strict dark-only theme (no light mode or `dark:` prefixes). Fonts: `Inter` (weights 400–700, `tabular-nums` for counters/tables) and `Geist Mono` (`font-mono` for IDs/JSONB logs).
- Dashboard shell lives in `src/app/(dashboard)/layout.tsx` (footerless sidebar + `<main>` with `max-w-6xl`). Keep `src/app/layout.tsx` minimal (no sidebar, no `<main>`).

### 6. Verification Before Finishing

- Run `npm run typecheck`, `npm run lint`, and `npm test` (once Vitest is configured). Report any failing check honestly; never silence errors with type casts.

<!-- END:user-agent-rules -->
