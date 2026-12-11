# CSCL SMM Hub

[![CI Quality Gate](https://github.com/Winlanto/cscl-smm-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/Winlanto/cscl-smm-hub/actions/workflows/ci.yml)

Internal Corporate B2B SaaS Dashboard for multi-platform esports content scheduling, validation, and analytics.

CSCL SMM Hub centralizes drafting, validation, scheduling, publishing, historical backfill, and performance tracking across Discord, Telegram, X/Twitter, FACEIT, and the CSCL Website.

## Key Engineering Highlights

- **1:1 Horizontal Platform Tabs & Registry-Driven UI:** Build multi-platform delivery plans from `ACTIVE_PLATFORMS` with Smart Defaults, deterministic N-to-1 Discord channel mapping (including archived sponsor channels), and duplicate protection enforced by Zod v4 plus MariaDB's `@@unique([postId, platform])` invariant.
- **Direct-to-R2 Media Pipeline:** Generate short-lived S3 Presigned URLs (`@aws-sdk/s3-request-presigner`) with server-generated UUID keys and strict MIME whitelisting for direct browser uploads to Cloudflare R2 ($0 egress, zero server `Buffer` proxying).
- **Fault-Tolerant Scheduler (Zero-Bloat):** MariaDB-backed queue triggered via system `crontab` with atomic `PROCESSING` locks, 5-minute stale lock recovery, `Promise.allSettled()` failure isolation, and 10-second `AbortSignal` timeouts.
- **Dual-Mode Post Editing:** In-place `NATIVE_EDIT` for Discord, Telegram, and the CSCL Website; opt-in `REPLACE_ON_EDIT` for X/Twitter and FACEIT.
- **Time-Window Clustered Backfill & Idempotent Sync:** Reconstruct and sync historical posts from external platforms without duplicates using `(platform, externalId)` unique constraints.
- **Database-Driven Few-Shot AI Assistant:** Generate drafts from tournament bullet points using category-matched exemplar posts (`isExemplar`) queried from MariaDB, with mandatory human review.

## Approved Tech Stack (Zero-Bloat)

- **Framework & Language:** Next.js 16 (App Router, Server Actions), React 19, TypeScript 5+ (`strict`, `noUncheckedIndexedAccess`)
- **Database & ORM:** MariaDB 11, Prisma 7 (`prisma-client`, `@prisma/adapter-mariadb`, `mariadb`); local development uses a Docker container
- **Object Storage:** Cloudflare R2 (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`)
- **Forms & Validation:** Zod v4, `react-hook-form` (`@hookform/resolvers`)
- **Styling & UI:** Tailwind CSS v4 (CSCL brand tokens via `@theme inline`, dark-only App Shell), `Inter` + `Geist Mono` (`next/font/google`), `shadcn/ui`, `react-markdown`
- **Authentication & Runtime:** CSCL Identity-Aware Proxy (`nginx` `X-Auth-*` headers); production `server.mjs` uses a Unix Domain Socket with `0660` permissions
- **Infrastructure:** Docker & Docker Compose, system `crontab`, GitHub Actions GitHub Actions CI
- **Testing:** Vitest for unit and integration tests

## Architecture & Technical Specification

See the [Architecture & Technical Specification](./docs/ARCHITECTURE.md).

## Scripts

- `npm run lint` — run ESLint
- `npm test` — run Vitest tests using `vitest.config.mts`
- `npm run build` — create the production build
- `npm run typecheck` — run the TypeScript typecheck
- GitHub Actions CI Quality Gate (`.github/workflows/ci.yml`) runs lint, test, build, and typecheck.

## Local Development Quickstart

```bash
cp .env.example .env
npm install
docker compose up -d
npx prisma migrate dev
npx prisma generate
npm run dev
```

## AI-Assisted Engineering Workflow

- Compact, vendor-agnostic root `AGENTS.md` points to `docs/ARCHITECTURE.md` as the Single Source of Truth.
- `.github/agents/` separates the `Builder` role from the harness-enforced, read-only `Reviewer`.
- The `QA` role is scheduled for Stage 2.
- Critical core ownership remains manual-only: Prisma migrations, auth/Whitelist, R2 Presigned URLs, social adapters, and scheduler.

## License

Proprietary / Source-Available (`UNLICENSED` — All Rights Reserved). See `./LICENSE` for details.
