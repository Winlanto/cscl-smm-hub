# CSCL SMM Hub — Technical Specification & Architecture (SRS & SAD / Design Doc)

**Document Status:** Approved for Development (v2.7 — CSCL PaaS Architecture: MariaDB/MySQL, Nginx Identity-Aware Proxy & Unix Socket Runtime; 1:1 Horizontal Platform Tabs UX, Omnichannel MVP-First Roadmap, Vitest + CI Quality Gate & AI-Assisted Engineering Workflow)  
**Repository:** `cscl-smm-hub`  
**System Type:** Internal Corporate Web Dashboard (Internal Tool / B2B SaaS Architecture) hosted on a dedicated subdomain (`smm.cscl.gg`) within the CSCL ecosystem.  
**Repository Mode & License:** Public Source-Available (`UNLICENSED` / All Rights Reserved — public code visibility for engineering portfolio review with legal prohibition of commercial copying and strict Zero Secrets in Code isolation).

---

## 1. Purpose & Business Goals

**CSCL SMM Hub** is a centralized pipeline for drafting, validating, scheduling, archiving history, and automatically publishing content across the CSCL esports ecosystem.

### Key Business Objectives:

1. **Batch Scheduling:** Enable the content manager to prepare a batch of posts for a full day or week in a single session and assign them to specific time slots in an interactive calendar.
2. **Flexible Multi-Posting via Horizontal Platform Tabs (1:1 per Platform):** Publish across 5 target platforms (**Discord**, **Telegram**, **X / Twitter**, **FACEIT**, and the **CSCL Website**) under a strict at-most-one-card-per-platform model (`@@unique([postId, platform])`), enabling or excluding any platform via checkbox toggles in a single-screen horizontal tab bar without vertical scroll bloat.
3. **Deterministic N-to-1 Categorization & Exemplar Knowledge Base:** Organize posts into 4 abstract business categories deterministically mapped from Discord channels via the registry (`#announcements` -> `ANNOUNCEMENTS`, `#league-standings` -> `STANDINGS`, `#cs2-news` -> `CS2_NEWS`, sponsor channels such as `#esea-latest-news` -> `SPONSOR` with an `archived` flag for completed partnerships), backfill historical posts from the fixed archive epoch date (`ARCHIVE_EPOCH_DATE`), and reuse top-performing posts (`isExemplar`) as templates and AI few-shot examples.
4. **Human-Error Prevention:** Automated enforcement of character limits, media file size/format rules, and Markdown rules per target card, paired with an interactive **Live Preview** prior to publishing.
5. **Fault Tolerance & Granular Retry:** External API failure isolation, strict 10-second timeouts, automated retries for transient network errors, stale lock recovery, and one-click retries for failed targets only.
6. **History-Driven AI Assistant (Stage 5):** Automated draft generation from tournament/match bullet points using real category exemplars queried directly from MariaDB/MySQL (**Few-Shot Prompting**), governed by mandatory human review (**Human-in-the-Loop**).
7. **Sponsor Analytics & Unified Comment Inbox (Stage 6):** Zero-cost collection of reach and engagement metrics across platforms paired with the main CSCL website link tracker for one-click sponsor reports, plus a Unified Comment Inbox on the main dashboard.

---

## 2. Page Map & Application Routing

The UI architecture is divided into dedicated operational screens with zero functional overlap:

- **Upstream SSO & Sign-Out (`/__cscl/logout`):** Staff authentication and app access lists are enforced upstream by the CSCL `nginx` Identity-Aware Proxy before any request reaches the Node.js process (stripping session cookies and injecting verified `X-Auth-Email`, `X-Auth-Name`, `X-Auth-Id`, `X-Auth-Scopes`, and `X-Auth-Department` headers). No `/login` route exists in the app; signing out uses a relative `/__cscl/logout` link in `AppSidebar` that clears the app-scoped session on `smm.cscl.gg`.
- **`/` (Dashboard — Operational Summary):** Primary control center displaying `FAILED` and `PARTIAL` posts requiring immediate `Retry`, the upcoming 24-hour publication queue, weekly publishing metrics, and the **Unified Comment Inbox** (unanswered questions from Telegram discussion groups, Discord threads, and the CSCL website with inline reply support, plus direct thread links for X and FACEIT) with 30-second auto-refresh polling.
- **`/calendar` (Interactive Schedule Grid):** Day and week calendar view with category color-coding (`ANNOUNCEMENTS`, `STANDINGS`, `CS2_NEWS`, `SPONSOR`) and tournament timezone locking for batch scheduling.
- **`/posts` (Post Archive & Registry):** Complete searchable table of all posts (including backfilled historical records; search covers `Post.title` and `PostTarget.content`) using the **Compact Row List + Slide-over Sheet** UI pattern (60px compact rows with status filter tabs, one-click "+7 days" post cloning, manual Delta Sync button for external posts, and a slide-over preview sheet).
- **`/analytics` (Sponsor Analytics & Reports):** Aggregated metrics dashboard (views, likes, reactions + exact click counts synced from the main CSCL website tracker) filterable by category, sponsor campaigns, and tournament dates for exporting reports.
- **`/posts/new` (Multi-Posting Constructor):** Primary workspace for creating posts:
  - Category selector (`ANNOUNCEMENTS`, `STANDINGS`, `CS2_NEWS`, `SPONSOR`) with automatic default active Discord channel pre-selection (when the category has a single active channel; when multiple active sponsor channels exist, the operator picks the target channel without overwriting manual overrides) and "Pre-fill from category exemplar" action.
  - **Shared post envelope:** required **`title`** (1–100 chars in UI/Zod; dispatched to every selected platform — as a dedicated article heading field on `SITE` and as a formatted message header on Discord, Telegram, X, and FACEIT), dynamic Discord timestamp generator, and 0–1 banner uploader (PNG/JPG) featuring instant local preview via `URL.createObjectURL` (`URL.revokeObjectURL` cleanup on replacement/removal) and deferred direct `PUT` upload to Cloudflare R2 (S3) on Submit.
  - **Horizontal Platform Tabs Bar (`PostTarget`, 1:1 per active platform):** Because real CSCL posts ship with a banner image (triggering Telegram's 1024-char `sendPhoto` caption ceiling, FACEIT's 340-char / 3-line ceiling, X's 280-char plain-text ceiling, and per-platform tracking links), post body copy is stored per platform in `PostTarget.content`. Below the shared envelope, a single-row **Horizontal Platform Tabs Bar** renders all connected adapters from `ACTIVE_PLATFORMS` (pre-checked via Smart Defaults, configurable via `AppSetting` in Stage 4). Each tab header simultaneously displays an enable/disable checkbox, platform label, and reactive character/line counter (`evaluatePlatformLimits`, highlighting overflow warnings `⚠️` even on inactive tabs), paired with `←` / `→` tab-step buttons (0 enabled platforms allowed for an envelope `DRAFT`; minimum 1 required for publishing or scheduling). Below the tab bar, a single full-width workspace renders the active tab's `textarea` (plus the active Discord channel selector from `DISCORD_CHANNELS` when `DISCORD` is selected, and optional platform metadata controls) alongside a **"Fill other enabled platforms"** helper for short announcements (copying base text across enabled tabs while automatically stripping Markdown `**`, `#`, and `<https://...>` angle brackets for X/Twitter, keeping `PostTarget.content` as the sole database text column without `Post.content`).
  - **Split-View Live Preview (Stage 4, Task 4.1):** A visual Markdown preview pane (`shadcn/ui` + `react-markdown`) mounts side-by-side (50/50 split on desktop) next to the active tab's `textarea` without vertical page scrolling.
- **`/posts/[id]` (Post Inspector, Logs & Editor):** Full edit form for `DRAFT` and `SCHEDULED` posts; granular delivery status monitor, raw JSONB API response viewer, and per-target `Retry` actions for `FAILED` targets. For already published posts (`PUBLISHED`), supports dual-mode editing via saved `externalId`: in-place native editing (`NATIVE_EDIT` enabled by default for Discord, Telegram, and CSCL Website) and opt-in delete-and-repost replacement (`REPLACE_ON_EDIT` via an unchecked-by-default "Recreate post" checkbox for X/Twitter and FACEIT to protect the free X API write quota and existing tweet view counts). For already published posts (`PUBLISHED`), published platform tabs cannot be silently unchecked — removal requires an explicit "Delete post on platform" action (`adapter.delete(externalId)`).
- **`/settings` (Integrations & Channel Routing):** Read-only status monitoring and health-check interface for the Discord channel registry (`channelKey` to Webhook / Channel ID: `announcements`, `league-standings`, `cs2-news`, plus sponsor channels, e.g., `esea-latest-news`, supporting an `archived` flag for past contracts) and platform API tokens stored strictly in `.env` (enforcing Zero Secrets), paired with editable global season variables (active promo code `cscl`, hub and tournament URLs) and a configurable default platform preset (`default_targets` configuring which platforms are checked by default on `/posts/new`), persisted in the `AppSetting` MariaDB/MySQL table introduced in Stage 4 (Task 4.3).

---

## 3. Target Platforms & Constraints Matrix (Platform Registry)

| Platform         | Identifier | Character Limit                                     | Markdown Support                           | Max Media Files | Integration Method                             |
| :--------------- | :--------- | :-------------------------------------------------- | :----------------------------------------- | :-------------- | :--------------------------------------------- |
| **Discord**      | `DISCORD`  | 2000                                                | Yes (Discord MD + role pings & timestamps) | 10              | Discord Webhook / Bot REST API (multi-channel) |
| **Telegram**     | `TELEGRAM` | 4096 (1024 with media)                              | Yes (MarkdownV2 / HTML)                    | 10 (MediaGroup) | Telegram Bot HTTP API                          |
| **X (Twitter)**  | `TWITTER`  | 280                                                 | No (Plain text)                            | 4               | X API v2 (OAuth 2.0, free tier write quota)    |
| **FACEIT**       | `FACEIT`   | 340 (max 3 lines to prevent "Read more" truncation) | Yes                                        | 1               | FACEIT Organizer / Hub API                     |
| **CSCL Website** | `SITE`     | 2000                                                | Yes (Full MD)                              | 10              | Internal Protected REST / Webhook              |

_Note (MVP Media Unification): The table above reflects hard external platform API ceilings. In the MVP, the editor UI and Zod v4 validation restrict each post to 0–1 universal banner image (PNG/JPG, natively supported across all 5 platforms without transcoding), while the database schema (`Post.mediaUrls: Json`, persisted as a JSON string array in MariaDB/MySQL and validated via Zod v4 as `string[]`) and `PublishPayload` contract retain `mediaUrls: string[]` for historical Backfill compatibility and future multi-image expansion without schema migrations._

---

## 4. Approved Technology Stack (2026)

Engineered around the **Zero-Bloat Production Stack** principle — enterprise reliability without unnecessary infrastructure overhead:

- **Framework:** Next.js 16 (App Router, React Server Components, Server Actions; React Compiler & Cache Components disabled).
- **Language:** TypeScript 5+ (`strict: true`, `noUncheckedIndexedAccess: true`, zero `any` policy).
- **Database & ORM:** MariaDB 11 / MySQL + Prisma 7 (`provider = "mysql"` with `@prisma/adapter-mariadb` and `mariadb`, InnoDB ACID transactions, `FOR UPDATE SKIP LOCKED`, composite unique indexes, `@db.Text` for post bodies, and JSON storage for `mediaUrls`, API payloads, metrics, and metadata). Production connects to the pre-provisioned CSCL MariaDB schema (`~/app.env`); local development runs a parity MariaDB 11 container via `docker-compose.yml`.
- **Object Media Storage:** Cloudflare R2 + `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (direct client-side Presigned URL uploads without server-side Buffer proxying, providing public HTTPS media URLs across both localhost development and production).
- **Forms & Validation:** Zod v4 (end-to-end runtime validation) + `react-hook-form` (`useWatch`) + `@hookform/resolvers` for managing horizontal platform tabs, enable/disable checkboxes, and reactive character/line counters.
- **Styling & UI:** Tailwind CSS v4 (official CSCL brand tokens from `src/app/cscl.css` mapped to semantic tokens via `@theme inline` in `globals.css`, strict dark-only CSCL ecosystem theme) + `Inter` (Latin & Cyrillic, `tabular-nums` for counters and tables) and `Geist Mono` (IDs, codes, JSONB logs) via `next/font/google` + selective source primitives from `shadcn/ui` (`Calendar`, `Tabs`, `Dialog`, `Select`, `Popover`, `Badge`, `Sheet`) + `react-markdown`.
- **Authentication & Authorization:** CSCL Identity-Aware Proxy (`nginx` SSO + `X-Auth-*` Headers & Scope RBAC) — zero-cookie upstream staff authentication paired with `src/lib/auth.ts` (`decodeURIComponent` parsing of `X-Auth-Email`, `X-Auth-Name`, `X-Auth-Id`, `X-Auth-Scopes`, `X-Auth-Department`; fine-grained authorization strictly via `X-Auth-Scopes` such as `app.access`, `posts.write`, `posts.publish`, `settings.manage`; deterministic local dev identity fallback in `NODE_ENV === "development"`), eliminating Better Auth and session tables per Zero-Bloat / YAGNI.
- **Logging:** Custom zero-dependency structured JSON logger (`src/lib/logger.ts`).
- **Infrastructure & Process Runtime:** Custom Next.js Node.js entrypoint (`server.mjs`) binding exclusively to a **Unix Domain Socket** (`process.env.APP_SOCKET` with `0660` permissions and stale socket cleanup, falling back to `localhost:3000` in local dev) managed by `systemd --user` (`app.service` with `UMask=0007`, `Restart=always`) + in-process 60-second scheduler ticker + daily `mariadb-dump` backups to Cloudflare R2 + `docker-compose.yml` for local MariaDB 11 development (deliberately excluding Redis, BullMQ, and production Docker containers).
- **Testing & CI Quality Gate:** Vitest (unit and integration testing for Zod v4 schemas, OWASP media validation, adapter contracts, scheduler logic, and backfill clustering; heavy E2E/Playwright deliberately deferred per YAGNI) + GitHub Actions CI Quality Gate (`npm run typecheck`, `npm run lint`, `npm test`, `next build`) prior to deployment.

---

## 5. Repository Architecture

```text
cscl-smm-hub/
├── .github/
│   ├── agents/                 # AI engineering role profiles
│   │   ├── builder.agent.md    # Code generation and UI implementation
│   │   ├── reviewer.agent.md   # Read-only audit and compliance profile
│   │   └── qa.agent.md         # Isolated test generation profile (Stage 3+)
│   └── workflows/
│       ├── ci.yml              # Automated CI Quality Gate: typecheck, lint, Vitest, build
│       └── deploy.yml          # Automated CI/CD server deployment on git push
├── .env.example                # Sanitized environment variable template (zero secrets)
├── AGENTS.md                   # Compact vendor-agnostic AI engineering rules (60-100 lines)
├── LICENSE                     # Proprietary All Rights Reserved (Source-Available) license
├── README.md                   # Portfolio showcase (screenshots, business impact, stack)
├── docker-compose.yml          # Local MariaDB 11 development container with healthcheck
├── server.mjs                  # Production Unix Domain Socket (APP_SOCKET 0660) Next.js entrypoint + 60s scheduler ticker; TCP :3000 fallback in dev
├── prisma.config.ts            # Prisma 7 CLI & migration datasource configuration
├── vitest.config.mts           # Vitest configuration for core logic tests
├── prisma/
│   ├── schema.prisma           # Database schema (evolves incrementally across stages)
│   └── backfill.ts             # CLI script for historical post import (Discord/TG/Site)
├── docs/
│   └── ARCHITECTURE.md         # Technical specification (Single Source of Truth)
└── src/
    ├── app/                    # Next.js 16 App Router
    │   ├── cscl.css            # Official CSCL brand palette (brand.cscl.gg, committed untouched)
    │   ├── globals.css         # Tailwind CSS v4 + semantic brand tokens (@theme inline)
    │   ├── layout.tsx          # Root Layout: Inter / Geist Mono fonts and dark canvas baseline (min-h-dvh)
    │   ├── (dashboard)/        # App Shell Route Group (layout.tsx: sidebar with /__cscl/logout + <main> max-w-6xl): /, /calendar, /posts, /analytics, /posts/new, /posts/[id], /settings
    │   └── api/
    │       ├── cron/publish/   # Protected 1-minute scheduler endpoint
    │       └── health/route.ts # Application healthcheck endpoint
    ├── config/
    │   ├── env.ts              # Zod v4 validation for process.env (incremental YAGNI schema)
    │   └── platforms.ts        # Platform limits, categories, and Discord channel registry
    ├── modules/
    │   ├── posts/              # Server Actions, Zod v4 schemas, CRUD, exemplar queries
    │   └── scheduler/          # Atomic queue locking, Stale Lock Recovery, dispatcher
    ├── services/
    │   ├── social/             # Adapter Pattern for external social APIs
    │   │   ├── types.ts        # SocialPlatformAdapter contract + timeout wrapper
    │   │   ├── discord.ts      # Multi-channel Discord publishing + role pings
    │   │   ├── telegram.ts     # Text and single-photo Telegram publishing (MediaGroup reserved for future expansion & Backfill)
    │   │   ├── site.ts         # CSCL Website publishing
    │   │   ├── twitter.ts      # X (Twitter) publishing
    │   │   ├── faceit.ts       # FACEIT publishing
    │   │   └── index.ts        # Adapter Registry (Factory)
    │   ├── storage/            # Object storage and media validation
    │   │   ├── media.ts        # Pure client/server PNG/JPG MIME, 1B–5MB size, and magic-bytes validation (zero server imports)
    │   │   └── r2.ts           # Presigned PUT URL generator with signableHeaders for direct Cloudflare R2 uploads
    │   └── ai/                 # Database-driven Few-Shot LLM service (Stage 5)
    ├── components/
    │   ├── layout/             # App Shell: AppSidebar (desktop sidebar + mobile drawer)
    │   ├── ui/                 # shadcn/ui primitives
    │   ├── calendar/           # Schedule grid and time-slot cards
    │   └── editor/             # Post constructor, horizontal platform tabs (1:1), Live Preview
    └── lib/
        ├── db.ts               # Prisma Client singleton (@prisma/adapter-mariadb)
        ├── logger.ts           # Custom structured JSON server logger
        └── auth.ts             # CSCL X-Auth-* header parser (decodeURIComponent) & X-Auth-Scopes RBAC guard
```

---

## 6. Database Schema (Prisma 7 + MariaDB / MySQL — Evolutionary Design)

Following the **Walking Skeleton & YAGNI** principle, the database schema evolves incrementally across stages via atomic Prisma migrations rather than creating unused tables upfront.

### 6.1. Stage 1 Core Schema (Walking Skeleton Migration)

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "mysql"
}

enum Platform {
  DISCORD
  TELEGRAM
  TWITTER
  FACEIT
  SITE
}

enum PostCategory {
  ANNOUNCEMENTS // Discord #announcements channel
  STANDINGS     // Discord #league-standings channel
  CS2_NEWS      // Discord #cs2-news & general ecosystem updates
  SPONSOR       // Sponsor Discord channels (N-to-1 registry mapping, e.g. #esea-latest-news)
}

enum PostStatus {
  DRAFT       // Saved draft
  PUBLISHED   // Successfully published across all assigned target cards
  PARTIAL     // Partially published (some target cards succeeded, others FAILED)
  FAILED      // Publication failed across all assigned target cards
}

enum TargetStatus {
  PENDING     // Awaiting dispatch
  PUBLISHED   // Successfully published on the target channel
  FAILED      // External platform API error
}

model Post {
  id        String       @id @default(cuid())
  title     String?      // Required in UI/Zod (1–100 chars) & sent to all platforms; nullable in DB for Discord/TG-only historical Backfill without a SITE article
  category  PostCategory @default(ANNOUNCEMENTS)
  mediaUrls Json         // JSON array of public HTTPS URLs hosted on Cloudflare R2 (validated as string[] via Zod v4)
  status    PostStatus   @default(DRAFT)

  // Per-platform copy lives in PostTarget.content (Task 1.5a migration)
  targets   PostTarget[] // Per-platform target delivery records (at most 1 per platform per post)

  createdAt DateTime     @default(now())
  updatedAt DateTime     @updatedAt
}

model PostTarget {
  id          String       @id @default(cuid())
  postId      String
  post        Post         @relation(fields: [postId], references: [id], onDelete: Cascade)

  platform    Platform
  content     String       @db.Text // Platform-tailored post body (@db.Text bypasses MySQL default VARCHAR(191) ceiling)
  status      TargetStatus @default(PENDING)
  externalId  String?      // External message/post ID returned by the platform API

  apiResponse Json?        // Raw JSONB response payload from the platform API
  publishedAt DateTime?
  updatedAt   DateTime     @updatedAt

  @@unique([postId, platform])     // Permanent 1:1 per-platform uniqueness per post
  @@unique([platform, externalId]) // Idempotency for Backfill, Delta Sync, and Database Disaster Recovery
}
```

### 6.2. Incremental Schema Extensions (Stages 2–6)

- **Stage 2 (Post Inspector, Horizontal Platform Tabs & Full 5-Platform Omnichannel MVP):** Target Metadata Migration (Task 2.2) adds `channelKey String @default("default")` (recording the target Discord channel key such as `announcements` or a sponsor channel like `esea-latest-news` for Stage 5 AI Few-Shot filtering and Stage 6 sponsor analytics) and `metadata Json?` to `PostTarget`, while **preserving** `@@unique([postId, platform])` (eliminating "+" multi-card duplication per platform per YAGNI).
- **Stage 3 (Scheduler Queue & Staff Identity Attribution):**
  - **Scheduler Migration (Task 3.2):** Extends `PostStatus` with `SCHEDULED` and `PROCESSING`; adds `scheduledFor DateTime?` and `@@index([status, scheduledFor])` to `Post`; adds `retryCount Int @default(0)` to `PostTarget`.
  - **Staff Attribution Migration (Task 3.3):** Adds `authorEmail String?` and `authorName String?` on `Post` (populated from upstream `X-Auth-Email` and `X-Auth-Name` headers without external `User` or `Session` tables).
- **Stage 4 (Production UX Polish, Exemplars, App Settings & History Backfill):** Adds `isExemplar Boolean @default(false)` to `Post` (Task 4.2) and introduces the `AppSetting` table (`key String @id`, `value Json`, `updatedAt DateTime @updatedAt`) storing editable season variables and the `default_targets` preset for `/settings` (Task 4.3).
- **Stage 5 (AI Few-Shot):** Adds `aiPrompt String? @db.Text` and `@@index([category, isExemplar, status])` to `Post`.
- **Stage 6 (Analytics & Comment Inbox):** Adds `metrics Json?` to `PostTarget` and introduces the `PostComment` model (`content String @db.Text`, `@@index([isReplied, createdAt])`).

---

## 7. Core Engineering & Operational Mechanisms

### 7.1. Unified Social Adapter Contract (`SocialPlatformAdapter`)

Every module inside `src/services/social/` implements a strict contract with an enforced `AbortSignal.timeout(10000)`, `channelKey` routing support, and post-publication lifecycle methods by `externalId`:

- **`NATIVE_EDIT` Strategy (Discord, Telegram, CSCL Website):** The `edit()` method issues an in-place `PATCH`/edit request to update post text while preserving existing reactions, comments, and the original `externalId`.
- **`REPLACE_ON_EDIT` Strategy (X/Twitter, FACEIT):** Because the free X API v2 tier and FACEIT API do not support editing published text, updates execute only when explicitly checked by the operator via a `delete(externalId)` call followed by a fresh `publish(payload)` call, overwriting the new `externalId` in `PostTarget`.
- **Per-Platform Title, Text Formatting & `evaluatePlatformLimits` Counting:** `DISCORD` assembles `# ${title}\n\n${text}` (with a mandatory space after `#`, matching CSCL broadcasts that use `##` and `###` subheadings in the body) and counts the raw Markdown payload length against the 2000-character API limit. This includes the title header, all Markdown markers, full `[label](url)` syntax and URLs, lists, and blockquotes, matching Discord API validation. `TELEGRAM` assembles `**${title}**\n\n${text}` in the pure domain/preview formatter (`<= 1024` characters with a photo / `<= 4096` text-only), then counts effective visible rendered length after converting `[label](url)` to `label` and stripping formatting markers; API-specific markup escaping remains inside `telegram.ts`. `FACEIT` assembles `${title}\n${text}` and counts effective visible rendered length after the same link-label conversion and formatting-marker removal, with both a 340-character ceiling and a 3-rendered-line visual ceiling to prevent "Read more" truncation. `SITE` sends `title` as a dedicated article heading field and counts only the body length after `site.ts`'s partial Markdown conversion and sanitization (including unsupported `#` headings, country flag emojis, and `<https://...>` angle brackets); the title is not included. `TWITTER` assembles plain text `${title}\n\n${text}` without Markdown asterisks and counts that output against its 280-character limit.

```ts
export type EditStrategy = "NATIVE_EDIT" | "REPLACE_ON_EDIT";

export interface PublishPayload {
  title?: string;
  text: string;
  mediaUrls: string[];
  channelKey: string;
  metadata?: Record<string, unknown>;
}

export interface PublishResult {
  success: boolean;
  externalId?: string;
  rawResponse?: unknown;
  errorMessage?: string;
}

export interface SocialPlatformAdapter {
  readonly platform: Platform;
  readonly editStrategy: EditStrategy;
  publish(payload: PublishPayload): Promise<PublishResult>;
  edit?(externalId: string, payload: PublishPayload): Promise<PublishResult>;
  delete?(externalId: string, channelKey?: string): Promise<boolean>;
}
```

### 7.2. Fault-Tolerant Scheduler & Stale Lock Recovery (Stage 3)

1. **Stale Lock Recovery:** Triggered every 60 seconds by the in-process ticker in `server.mjs` (avoiding external HTTP cron calls blocked by `nginx` staff SSO); before locking new jobs, the worker resets any `PROCESSING` posts whose `updatedAt` timestamp is older than 5 minutes (recovering from `systemd --user` restarts) back to `SCHEDULED`.
2. **Atomic Lock:** Selects posts with `status = 'SCHEDULED'` and `scheduledFor <= NOW()`, transactionally claiming them using MariaDB InnoDB row-level locking (`FOR UPDATE SKIP LOCKED` or a conditional `UPDATE ... WHERE status = 'SCHEDULED' AND scheduled_for <= NOW()`) to transition them atomically to `PROCESSING`, preventing race conditions and duplicate publishing during overlapping ticker invocations.
3. **Isolated Concurrent Dispatch:** All child `PostTarget` records (`status = 'PENDING'`) execute concurrently via `Promise.allSettled()`. Transient HTTP errors (`502`, `503`, `429`) trigger up to 3 automatic retries.
4. **Status Aggregation:** The master `Post` status resolves automatically to `PUBLISHED`, `PARTIAL`, or `FAILED`.

### 7.3. Operational Standards (Timezones, Media Pre-Validation, Accidental Push Guard)

- **Registry-Driven Platform Tabs & 1:1 Platform Invariant (YAGNI):** The `/posts/new` constructor renders horizontal platform tabs strictly from implemented and registered adapters in `ACTIVE_PLATFORMS` (`src/config/platforms.ts` / `src/services/social/index.ts`) rather than the raw database `Platform` enum, enabling incremental one-by-one platform rollout without dead tabs. Because each `Post` belongs to a single `PostCategory`, each post maps to at most one `PostTarget` per `Platform` (enforced via structured form state, Zod v4 validation, and `@@unique([postId, platform])` in MariaDB/MySQL without "+" multi-card or `useFieldArray` complexity). Logical `channelKey` values for Discord are validated against `DISCORD_CHANNELS` (filtering out `archived: true` channels for new posts) and resolved to Webhook URLs via `.env`, allowing local development sandboxes to point all keys to a single test Discord Webhook URL without recreating production channels.
- **Unified Timezone Standard:** All database timestamps are stored strictly in UTC, while the calendar and editor UI display times in the selected tournament timezone (e.g., CET/MSK) paired with a dynamic Discord timestamp generator.
- **Client-Side Media Pre-Validation & Deferred Submit Upload (0–1 Banner):** In the MVP, each post accepts 0–1 image strictly in PNG or JPG format (excluding WebP and client/server transcoding for 100% native compatibility across all 5 platform APIs, including Telegram and FACEIT), sized between 1 byte and 5 MB, verified client-side via binary file signatures (PNG/JPEG magic bytes). Prior to Submit, previews render locally via `URL.createObjectURL` (calling `URL.revokeObjectURL` on replacement), and form submission locks across the entire "direct `PUT` to Cloudflare R2 -> Server Action" sequence to prevent duplicate submissions and orphaned uploads from abandoned tabs.
- **Accidental Push Guard:** The "Publish Now" action requires confirmation to prevent accidental immediate publishing during weekly batch-scheduling sessions.
- **Time-Window Clustering Backfill & Two-Tier Disaster Recovery:** The synchronization service fetches active posts from the fixed archive epoch date (`ARCHIVE_EPOCH_DATE` in `.env`) from all Discord channels in the registry (including `archived: true` channels from past sponsor contracts) with deterministic N-to-1 category mapping, the CSCL Website API, and Telegram JSON exports, normalizing timestamps to UTC. Cross-platform posts from the same day or +/-30-minute window are clustered into unified `Post` + `PostTarget` records via idempotent `upsert` on `@@unique([platform, externalId])`, while `SCHEDULED` posts and `DRAFT`s are backed up daily via `mariadb-dump` to Cloudflare R2.
- **Orphaned Media Lifecycle (Cloudflare R2):** Deleting a post or replacing a banner in a `DRAFT` (Task 2.1) invokes `DeleteObjectCommand` strictly for media URLs matching the `R2_PUBLIC_URL` prefix that are not referenced by any other `Post` record.
- **CDN Media Previews:** Banners hosted on the public Cloudflare R2 CDN render via standard `<img>` elements rather than proxying through `next/image` optimization.

### 7.4. Source-Available Licensing, Documentation & GitHub CI/CD Updates

- **Proprietary Code Protection (Source-Available):** `package.json` enforces `"private": true` and `"license": "UNLICENSED"`, paired with a root `LICENSE` file (`Copyright (c) 2026 CSCL. All Rights Reserved.`).
- **Zero Secrets in Code Policy:** All API credentials, Discord webhook URLs, Cloudflare R2 keys, and database/socket environment variables live strictly in `.env` / `~/app.env` (excluded via `.gitignore`); only `.env.example` is committed.
- **Continuous Deployment via GitHub:** `.github/workflows/ci.yml` enforces `npm run typecheck`, `npm run lint`, `npm test`, and `next build` before `.github/workflows/deploy.yml` deploys over SSH and runs `systemctl --user restart app`.

### 7.5. Non-Functional Requirements (NFR) & Server Actions Contract

- **Security:** Strict Server/Client module boundary (never import `db.ts`, `env.ts`, or `r2.ts` in `"use client"` components). Two-layer Zero-Trust security: upstream `nginx` Identity-Aware Proxy + Unix Domain Socket (`0660`, `UMask=0007`), paired with `src/lib/auth.ts` verifying `X-Auth-Email` and `X-Auth-Scopes` inside every Server Component and Server Action (never branching on `X-Auth-Department`, explicitly rejecting empty `X-Auth-Scopes`), plus OWASP media upload signing (`signableHeaders: new Set(["content-type", "content-length"])`) and isomorphic `createPostSchema(r2PublicUrl)`.
- **Observability & Unified Server Actions Contract:** Structured JSON logging (`src/lib/logger.ts`), persisted JSON `apiResponse` logs, and a standardized discriminated union `{ success: true; data: T } | { success: false; error: string }` across all Server Actions.

### 7.6. AI-Assisted Engineering Workflow & Governance

- **Portable Vendor-Agnostic Configuration:** Root `AGENTS.md` (60–100 lines) paired with `.github/agents/*.agent.md` (`Builder` and technical read-only `Reviewer` in Stages 1–2; `QA` added in Task 3.2).
- **Directory-Level Ownership Boundaries:**
  - **Delegated to Agents (Routine & Boilerplate):** `src/components/**`, UI layouts, tables, forms, standard Zod schemas/DTOs following an approved pattern, test fixtures/mocks (Stage 2+), and log triage.
  - **Strict Manual Control (Critical Core):** `prisma/**`, `src/lib/**` (`db.ts`, `auth.ts`, `logger.ts`), `server.mjs`, `src/services/**` (`r2.ts`, `media.ts`, social adapters), `src/modules/scheduler/**`, `X-Auth-*` / `X-Auth-Scopes` RBAC, transactions, idempotency, and retries.

---

## 8. Implementation Roadmap (Walking Skeleton Approach)

### Stage 1: Walking Skeleton (DB + R2 Storage + Base UI/CRUD + Real Posting)

- **Task 1.1 (Bootstrap & Environment):** Next.js 16 (`strict` TS), initial Docker DB setup, incremental Zod v4 `src/config/env.ts`. _(Done)_
- **Task 1.2 (Database Schema & Migration):** Stage 1 YAGNI `Post` and `PostTarget` models (`ANNOUNCEMENTS`, `STANDINGS`, `CS2_NEWS`, `SPONSOR`), unique constraints `@@unique([postId, platform])` and `@@unique([platform, externalId])`, initial migration, and `src/lib/db.ts`. _(Done)_
- **Task 1.3 (Cloudflare R2 Media Service):** `src/services/storage/r2.ts` Presigned `PUT` URL generator. _(Done)_
- **Task 1.4 (CSCL Design System & App Shell):** Official `src/app/cscl.css` + `@theme inline`, `Inter` / `Geist Mono`, responsive `(dashboard)` App Shell (`AppSidebar`). _(Done)_
- **Task 1.4a (AI-Assisted Workflow, Vitest & CI Quality Gate):** Root `AGENTS.md`, `builder.agent.md` + read-only `reviewer.agent.md`, `vitest.config.mts`, `.github/workflows/ci.yml`. _(Done)_
- **Task 1.4b (Base UI `/posts` & `/posts/new`, Server Actions CRUD, Deferred R2 Upload & Initial TDD Unit Tests):** Isomorphic `media.ts` (PNG/JPG magic bytes, 1 B – 5 MB), signed R2 headers, 11 Vitest unit tests, deferred R2 upload on Submit (`<img>`). _(Done)_
- **Task 1.5a (Adapter Contract, Active Platform Registry, Schema Migration, MariaDB Alignment & First Adapter — Discord):** Align database infrastructure with CSCL PaaS MariaDB/MySQL (switching `docker-compose.yml` and Prisma 7 to `provider = "mysql"` with `@prisma/adapter-mariadb`, updating `Post.mediaUrls` to `Json`, and `PostTarget.content` to `String @db.Text`), implement `src/config/platforms.ts` (`# ${title}\n\n${text}` for Discord and `evaluatePlatformLimits`), define `SocialPlatformAdapter`, build `src/services/social/discord.ts` + factory `index.ts`, update `/posts/new` and `/posts` ("Save Draft" + confirmation-guarded "Publish Now"), verify live Discord sandbox publishing, and add Vitest coverage for `platforms.ts`. _(In Progress)_
- **Task 1.5b (Incremental Second Adapter — Telegram):** Implement and register `telegram.ts` in `ACTIVE_PLATFORMS`, verify automatic tab/field surfacing in `/posts/new` (enforcing the 1024-char photo caption limit including formatted `title`), and verify live text + single-image publishing to a test Telegram channel.

### Stage 2: Post Inspector, Horizontal Platform Tabs & 5-Platform Omnichannel MVP

- **Task 2.1 (Post Details `/posts/[id]`, JSONB `apiResponse` Inspector & Native Edit/Delete):** Build `/posts/[id]` for inspecting, editing, and deleting `DRAFT` posts, displaying per-target statuses and an expandable raw JSON `apiResponse` inspector (`Geist Mono`), supporting `NATIVE_EDIT` and deletion via `externalId` for Discord and Telegram, and executing safe Cloudflare R2 media cleanup via `DeleteObjectCommand`.
- **Task 2.2 (Horizontal Platform Tabs, Smart Defaults, "Fill Other Platforms" Helper & `channelKey` Migration):** Apply `PostTarget` migration (`channelKey String @default("default")`, `metadata Json?`, preserving `@@unique([postId, platform])`), upgrade `/posts/new` to a single-screen Horizontal Platform Tabs Bar driven by `ACTIVE_PLATFORMS` (`react-hook-form` + `useWatch`) with per-tab enable/disable checkboxes, reactive character/line counters visible across all tab headers simultaneously, `←` / `→` tab-step controls, a "Fill other enabled platforms" helper (stripping Markdown for X), and N-to-1 Discord channel selection (`archived` filtering).
- **Task 2.3 (Incremental CSCL Site, X & FACEIT Adapters + `REPLACE_ON_EDIT`):** Incrementally implement, register in `ACTIVE_PLATFORMS`, and verify `site.ts` (`NATIVE_EDIT` + WYSIWYG markup adaptation), `twitter.ts` (X API v2), and `faceit.ts` in separate atomic commits, adding the opt-in `REPLACE_ON_EDIT` ("Recreate post" checkbox, unchecked by default) workflow on `/posts/[id]`.

### Stage 3: Scheduler Engine, CSCL PaaS Identity Guard & Production MVP Deployment

- **Task 3.1 (Custom JSON Logger):** Implement zero-dependency `src/lib/logger.ts`.
- **Task 3.2 (Scheduler Engine, In-Process Ticker, Granular Retry & QA Agent):** Extend schema with scheduler fields (`SCHEDULED`, `PROCESSING`, `scheduledFor`, `retryCount`), add schedule date/time UI, build `SchedulerService` (MariaDB InnoDB `FOR UPDATE SKIP LOCKED`, Stale Lock Recovery, 60s ticker, `Promise.allSettled` retries), add per-target `Retry` on `/posts/[id]`, and introduce `.github/agents/qa.agent.md`.
- **Task 3.3 (CSCL Identity-Aware Proxy `X-Auth-*` Guard, Scope RBAC & Staff Attribution):** Add `authorEmail` and `authorName` on `Post`, implement `src/lib/auth.ts` (`decodeURIComponent` parsing of `X-Auth-*` headers, `X-Auth-Scopes` RBAC across all Server Components and Server Actions including R2 Presigned URLs, dev fallback), and add `/__cscl/logout` to `AppSidebar`.
- **Task 3.4 (Unix Domain Socket Server `server.mjs`, `systemd --user` Deployment, Healthcheck, `mariadb-dump` Backups & CI/CD):** Implement `server.mjs` (`APP_SOCKET` with `0660` permissions; `:3000` fallback in dev), `GET /api/health`, `systemd --user` `app.service` (`UMask=0007`, `Restart=always`), daily `mariadb-dump` backups to Cloudflare R2, and `.github/workflows/deploy.yml` gated behind `ci.yml`.

### Stage 4: Production UX Polish (Live Preview, Calendar, Dashboard, Settings) & History Backfill

- **Task 4.1 (Split-View Live Preview):** Install selective `shadcn/ui` primitives and `react-markdown`, embedding a 50/50 side-by-side Live Preview pane next to the active tab's editor on `/posts/new`.
- **Task 4.2 (Compact Registry `/posts`, Calendar `/calendar` & Dashboard `/`):** Migrate `isExemplar`, build Compact Row List + Slide-over Sheet (`+7d` cloning, exemplar toggle, Delta Sync trigger), `/calendar`, and `/`.
- **Task 4.3 (Settings Page `/settings`):** Migrate `AppSetting`, build read-only `.env` health-checks alongside editable global season variables and `default_targets`.
- **Task 4.4 (Time-Window Clustered Backfill & Idempotent Sync):** Build `prisma/backfill.ts` and Delta Sync across Discord (`archived` included), Telegram JSON exports, and CSCL Website API ahead of Stage 5 AI.

### Stage 5: Database-Driven Few-Shot AI Assistant

- **Task 5.1 (AI Service with DB Exemplar Lookup):** Migrate `aiPrompt String? @db.Text` and query 3 recent `isExemplar: true` posts (`Post` + `PostTarget[]`, filtered by `channelKey` for `SPONSOR`) from MariaDB/MySQL.
- **Task 5.2 (Multi-Format Editor Generation):** Add AI prompt modal on `/posts/new` populating `title` and platform-tailored `PostTarget.content` across active tabs.

### Stage 6: Sponsor Analytics & Unified Comment Inbox

- **Task 6.1 (Main CSCL Site Click Tracker Integration):** Migrate `metrics`, auto-tag links, and poll CSCL Website click statistics.
- **Task 6.2 (Zero-Cost Social Metrics Collector & `/analytics` Page):** Collect views/reactions and build `/analytics` filterable by `SPONSOR` and `PostTarget.channelKey`.
- **Task 6.3 (Dashboard Unified Comment Inbox):** Migrate `PostComment` and connect Telegram, Discord, and Website comment feeds with inline replies on `/`.
