# CSCL SMM Hub

[![CI Quality Gate](https://github.com/Winlanto/cscl-smm-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/Winlanto/cscl-smm-hub/actions/workflows/ci.yml)

CSCL SMM Hub is an internal social publishing and operations dashboard for the CSCL esports ecosystem. It centralizes cross-platform post creation, delivery status, editing, media storage, and operational oversight in a single zero-bloat application.

**Source-Available:** `UNLICENSED` — All Rights Reserved. Public source visibility is provided for engineering portfolio review; commercial copying is prohibited.

## Implemented Features

**Current `main` — Stage 1 + Stage 2 Task 2.1**

- **Cross-platform publishing:** Real Discord Webhook publishing with `?wait=true` and Telegram Bot API publishing with HTML parsing, Unicode code/link tokenization, and UTF-16 1024-character media / 4096-character text limits.
- **Idempotent operations:** In-place `NATIVE_EDIT` and deletion for Discord and Telegram use the persisted `externalId`, with delivery failures isolated per platform.
- **Operational SSR Dashboard (`/`):** Database-backed summary and recent-post registry with no external health-ping overhead; registry-driven `Platforms` matrix reports active platforms as `Enabled` and remaining platforms as `Planned`.
- **Searchable Post Registry (`/posts`):** Combined title/content search plus status, category, and active-platform filters.
- **Post Inspector (`/posts/[id]`):** Draft editing, delivery status, guarded post/platform deletion, and expandable raw `apiResponse` JSON rendered in `Geist Mono`.
- **Horizontal Platform Tabs Bar (`platform-tabs-bar.tsx`):** 1:1 tabs for active platforms with per-platform enable/disable checkboxes and live per-tab character/line counters from `evaluatePlatformLimits`.
- **Direct Cloudflare R2 uploads:** Browser `PUT` uploads from Presigned URLs with signed `content-type` and `content-length` headers; PNG/JPEG magic-byte validation and reference-safe `DeleteObjectCommand` orphan cleanup.
- **Fault-isolated dispatch:** External HTTP delivery is settled with `Promise.allSettled` before MariaDB delivery persistence.
- **111 Vitest unit tests** covering schemas, adapters, platform limits, storage validation, and signed deletion behavior.
- **CI Quality Gate:** GitHub Actions runs `lint`, `test`, `build`, and `typecheck` before merge.
- **Portable AI-Assisted Engineering:** Root `AGENTS.md` plus `Builder` and harness-enforced read-only `Reviewer` profiles keep implementation and audit workflows repository-native.

## Tech Stack

| Area | Implemented technology |
| :--- | :--- |
| Framework | Next.js 16.4.6 App Router, React 19.3.0, React Server Components / Server Actions; React Compiler and Cache Components OFF |
| Language | TypeScript 5+ with `strict: true` and `noUncheckedIndexedAccess: true` |
| Database | MariaDB 11 with Prisma 7.10.1 (`prisma-client`, `@prisma/adapter-mariadb`, `mariadb`) |
| Storage | Cloudflare R2 via `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` |
| Validation & Forms | Zod v4.6.7 and typed React state |
| Styling | Tailwind CSS v4.3.3 with CSCL semantic brand tokens, `Inter`, and `Geist Mono` |
| Testing & CI | Vitest 5.1.2 and GitHub Actions |

## Roadmap

### Completed: Stage 1 & Task 2.1

- Stage 1 database core, R2 storage, design system, base UI/CRUD, Discord and Telegram adapters, Post Inspector, raw-response debugging, native edit/delete, and media orphan cleanup.

### Planned: Tasks 2.2–6.3

- **Task 2.2:** `PostTarget` (`channelKey`, `metadata`) migration, `react-hook-form` (`useWatch`), `← / →` step buttons, `"Fill other enabled platforms"` helper, and N-to-1 Discord channel selector.
- **Task 2.3:** Remaining CSCL Website, X API v2, and FACEIT adapters with `REPLACE_ON_EDIT`.
- **Stage 3:** MariaDB `FOR UPDATE SKIP LOCKED` scheduler, granular retry and stale-lock recovery, Unix socket `server.mjs` behind CSCL nginx `X-Auth-*` SSO/RBAC.
- **Stage 4:** Split-View Live Preview, calendar, settings, and clustered history Backfill/Delta Sync.
- **Stage 5:** Few-Shot AI assistant backed by MariaDB exemplar posts.
- **Stage 6:** Sponsor Analytics and Unified Comment Inbox.

## Local Quick Start

```bash
docker compose up -d
cp .env.example .env
npx prisma migrate dev
npx prisma generate
npm run dev
npm run check
```

Architecture and implementation decisions are specified in [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md).
