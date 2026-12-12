<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:user-agent-rules -->

# CSCL SMM Hub — AI Engineering Rules

Single Source of Truth: `docs/ARCHITECTURE.md` (v2.7). Read relevant sections before modifying code; never invent technologies outside the approved Zero-Bloat stack.

## 1. Approved Stack (2026)

- **Framework:** Next.js 16 (App Router, React 19, Server Components & Server Actions). React Compiler and Cache Components are **OFF**.
- **Language:** TypeScript 5+ (`strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`).
- **Database & ORM:** MariaDB 11 / MySQL + Prisma 7 (`provider = "prisma-client"` -> `src/generated/prisma`, `datasource db { provider = "mysql" }`, `@prisma/adapter-mariadb` + `mariadb`, config in `prisma.config.ts`).
- **Storage:** Cloudflare R2 via `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (direct client `PUT`, signed `content-type` + `content-length`).
- **Validation & Forms:** Zod v4 (`import { z } from "zod"`) + `react-hook-form`(planned Task 2.2 — not installed yet) (`useWatch`; 1:1 horizontal platform tabs without `useFieldArray` or "+" duplicate platform cards).
- **Styling:** Tailwind CSS v4 (`src/app/cscl.css` untouched + semantic `@theme inline` tokens in `src/app/globals.css`, dark-only CSCL palette, `Inter` + `Geist Mono`).
- **Auth & Runtime (Stage 3):** CSCL `nginx` Identity-Aware Proxy (`X-Auth-*` headers + `X-Auth-Scopes` RBAC via `src/lib/auth.ts`, no Better Auth / `/login` / cookies) + `server.mjs` Unix Domain Socket (`APP_SOCKET`, `0660`).
- **Testing:** Vitest 5 (`vitest.config.mts`, Node 24).

## 2. Strict Anti-Legacy & Code Invariants

- **Zero `any` & Zero Unsafe Casts:** Never use `any`, `as unknown as`, or non-null assertions `!` to silence `noUncheckedIndexedAccess`. Check bounds explicitly (`arr[0]?.prop ?? fallback`).
- **Next.js 16 Async Dynamic APIs:** `params`, `searchParams`, and `headers()` are `Promise`s and MUST be `await`ed. Do not create legacy Pages Router files or `middleware.ts`.
- **Prisma 7 & MariaDB Rules:**
  - Never use `prisma-client-js` or put `url = env("DATABASE_URL")` inside `prisma/schema.prisma`.
  - Do NOT read or scan generated files inside `src/generated/prisma/**` unless checking a specific enum/type import (`import type { ... } from "@/generated/prisma/enums"`).
  - In MariaDB/MySQL, `Post.mediaUrls` is `Json` (validated as `string[]` via Zod v4) and `PostTarget.content` uses `@db.Text`. Preserve the 1:1 invariant `@@unique([postId, platform])`.
- **Zod v4 Idioms:** Use Zod v4 APIs (`z.url()`, `.issues` on `ZodError`). Keep shared schemas isomorphic (e.g., `createPostSchema(r2PublicUrl)` accepting `r2PublicUrl` as a parameter).
- **Server/Client Boundary:** Never import `src/lib/db.ts`, `src/config/env.ts`, `src/lib/auth.ts`, or `src/services/storage/r2.ts` into `"use client"` files.
- **Server Actions Contract:** Every Server Action MUST return `{ success: true; data: T } | { success: false; error: string }` and never leak raw Prisma/stack errors to the UI.
- **Network Timeouts & Media Rendering:** Every external `fetch` MUST pass `signal: AbortSignal.timeout(10000)`. Render Cloudflare R2 / blob previews via standard `<img>` (not `next/image`).
- **Styling Discipline:** Use semantic tokens (`bg-background`, `bg-surface`, `border-border`, `text-foreground`, `text-muted`, `bg-primary`, `bg-success`, `bg-warning`, `bg-danger`) — never hardcode raw HEX colors or modify `src/app/cscl.css`.
- **Primary CTAs:** Pair `bg-primary` with dark `text-background font-semibold`; never use white text. Use CSCL semantic tokens only: no raw HEX or default `green-*`, `yellow-*`, or `red-*` colors.
- **UI Accessibility:** Never nest `<button>` inside `<button>` or put `role="checkbox"` inside `role="tablist"`. Render `aria-controls` only when its target DOM element is mounted.
- **Status Accuracy:** Never present static config/DB state as live `"Active"` or `"healthy"` without a real health check. Hide delivery `PENDING` warnings and the `Platform Delivery` inspector while `Post.status === "DRAFT"`.

## 3. Directory Ownership & Operational Boundaries

- **Agent-Delegated Zone:** `src/components/**`, route UI under `src/app/(dashboard)/**`, form/tab wiring, and routine Zod DTOs following approved contracts.
- **Manual Critical Core (DO NOT edit unless explicitly instructed in the prompt):** `prisma/**`, `src/lib/**`, `server.mjs`, `src/services/**`, `src/modules/scheduler/**`, `.github/workflows/**`, and `.env*`.
- **Zero Unauthorized Packages:** Never run `npm install` or add dependencies unless explicitly requested by the user.
- **Secrets Hygiene:** Never read, print, or commit `.env` values. Only `.env.example` may be tracked with sanitized placeholders.

## 4. Mandatory Verification Commands

Before declaring any implementation task complete, run and pass:

```bash
npm run typecheck
npm run lint
npm test
```

## 5. Builder Permissions & Test Scope

- Builder may implement or extend standard Zod v4 schemas and DTOs when following
  the established patterns in `src/modules/posts/schema.ts`.
- Builder may implement or extend unit-test boilerplate and mocks when following
  the established patterns in `src/services/social/discord.test.ts`.
- These permissions cover schemas, DTOs, test setup, fixtures, and mocks only;
  they do not authorize changes to protected implementation boundaries below.
- Do not add a competing validation library, test framework, or dependency.

## 6. Manual-Only Critical Boundaries

- Do not edit `prisma/**`, `src/lib/**`, or `server.mjs` without an explicit
  request naming that specific change.
- Do not edit `src/services/**` adapter or storage implementation logic without
  an explicit request naming that specific change.
- Do not edit `src/modules/posts/actions.ts` or `src/modules/scheduler/**`
  without an explicit request naming that specific change.
- Also keep `.github/workflows/**` and `.env*` manual-only; never read `.env`.
- Test-only boilerplate, fixtures, and mocks may follow the permission above,
  but must not alter protected adapter or storage implementation logic.

## 7. Documentation & Scope

- Keep changes limited to the requested files and behavior; preserve unrelated
  working code and existing documentation sections.
- Treat `docs/ARCHITECTURE.md` v2.7 as the source of truth when project details
  differ elsewhere.
- Never add packages unless explicitly requested.

## 8. Required Handoff

- Summarize changed files and verification results when completing a task.
- Report blockers and failed checks explicitly; do not imply an unverified pass.
<!-- END:user-agent-rules -->
