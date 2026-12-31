# CSCL SMM Hub — Technical Specification & Architecture (SRS & SAD / Design Doc)

**Document Status:** Approved for Development (v2.11 — Shipped since v2.10 (Task 2.3, in progress): `SITE` (CSCL Open API) and hybrid `TWITTER` (Buffer publish + X API v2 delete) adapters; >48h Telegram delete existence probe; concurrent `deletePost` keeping only failed targets, with a `Remove from Hub only` fallback; responsive 320px/360px+ UI polish; native `<dialog>` banner preview; zoned inline `ErrorAlert`; route-level `not-found.tsx` for `/posts/[id]`; Tailwind CSS v4 `@container` filters; 209 Vitest tests across 9 files. Baseline (v2.10) — CSCL PaaS Architecture: MariaDB/MySQL, Nginx Identity-Aware Proxy & Unix Socket Runtime; 1:1 Horizontal Platform Tabs UX, native `<textarea>` editor without heavy WYSIWYG in MVP + hybrid `Write | Preview | Split (xl+)` toggle and dialect-aware mini-toolbar in Stage 2 Task 2.4 ahead of Stage 3 deployment; unifying sponsor classification with the main CSCL Website via 3 content categories (`ANNOUNCEMENTS`, `STANDINGS`, `CS2_NEWS`) plus an orthogonal `Post.isSponsored` boolean (`Mark as sponsored`), live CSCL Discord channel registry (`archived`, `isPartnerChannel`, and `backfill` flags), and Variant A flexible Discord channel override with non-blocking amber Soft Warning and visible `disabled` archived channels; YAGNI scope pruning dropping `+7d` post cloning, standalone Stage 4 Split-View task, Slide-over Sheet, `AppSetting` table, external `/api/cron/publish` HTTP cron, and `PostComment` Unified Comment Inbox; adding `Unpublish to Draft` in Task 2.3 and CSCL Open API integration for `/articles` and 1-click short UTM links `links.cscl.gg`; Omnichannel MVP-First Roadmap, Vitest + CI Quality Gate & AI-Assisted Engineering Workflow)  
**Repository:** `cscl-smm-hub`  
**System Type:** Internal Corporate Web Dashboard (Internal Tool / B2B SaaS Architecture) hosted on a dedicated subdomain (`smm.cscl.gg`) within the CSCL ecosystem.  
**Repository Mode & License:** Public Source-Available (`UNLICENSED` / All Rights Reserved — public code visibility for engineering portfolio review with legal prohibition of commercial copying and strict Zero Secrets in Code isolation).

---

## 1. Purpose & Business Goals

**CSCL SMM Hub** is a centralized pipeline for drafting, validating, scheduling, archiving history, and automatically publishing content across the CSCL esports ecosystem.

### Key Business Objectives:

1. **Batch Scheduling:** Enable the content manager to prepare a batch of posts for a full day or week in a single session and assign them to specific time slots in an interactive calendar.
2. **Flexible Multi-Posting via Horizontal Platform Tabs (1:1 per Platform):** Publish across 5 target platforms (**Discord**, **Telegram**, **X / Twitter**, **FACEIT**, and the **CSCL Website**) under a strict at-most-one-card-per-platform model (`@@unique([postId, platform])`), enabling or excluding any platform via checkbox toggles in a single-screen horizontal tab bar without vertical scroll bloat.
3. **Deterministic N-to-1 Categorization & Exemplar Knowledge Base:** Organize posts in 3 content categories defined via the `POST_CATEGORIES` registry in `src/config/platforms.ts` (`ANNOUNCEMENTS`, `STANDINGS`, and `CS2_NEWS` are currently all active with `archived: false`; the registry supports Config-as-Code `archived: true` when needed) paired with an orthogonal commercial flag **`Post.isSponsored`** (1:1 parity with `article.sponsored` on the CSCL Website). In `DISCORD_CHANNELS`, `announcements` and `cs2-news` are active, `#league-standings` has `archived: true`, and partner channel `esea-latest-news` is active with `isSponsored: true`; routing `STANDINGS` therefore falls back to `#announcements` with a Soft Warning. `POST_CATEGORIES` and `DISCORD_CHANNELS` have independent archive flags, so an archived channel does not archive its content category. Posts are backfilled from the fixed archive epoch date (`ARCHIVE_EPOCH_DATE`), and top-performing posts (`isExemplar`) are reused as templates and AI few-shot examples.
4. **Human-Error Prevention:** Automated enforcement of character limits, media file size/format rules, and Markdown rules per target card, paired with an interactive **Live Preview** prior to publishing.
5. **Fault Tolerance & Granular Retry:** External API failure isolation, strict 10-second timeouts, automated retries for transient network errors, stale lock recovery, and one-click retries for failed targets only.
6. **History-Driven AI Assistant (Stage 5):** Automated draft generation from tournament/match bullet points using real category exemplars queried directly from MariaDB/MySQL (**Few-Shot Prompting**), governed by mandatory human review (**Human-in-the-Loop**).
7. **Sponsor Analytics & 1-Click Short UTM Link Generation via CSCL Open API (Stage 6):** Zero-cost collection of reach and engagement metrics across platforms paired with the CSCL Open API (direct server-side generation of short UTM links `links.cscl.gg` in 1 second without redirecting to the main domain, plus click metrics sync) for sponsor reporting.

---

## 2. Page Map & Application Routing

The UI architecture is divided into dedicated operational screens with zero functional overlap:

- **Upstream SSO & Sign-Out (`/__cscl/logout`):** Staff authentication and app access lists are enforced upstream by the CSCL `nginx` Identity-Aware Proxy before any request reaches the Node.js process (stripping session cookies and injecting verified `X-Auth-Email`, `X-Auth-Name`, `X-Auth-Id`, `X-Auth-Scopes`, and `X-Auth-Department` headers). No `/login` route exists in the app; signing out uses a relative `/__cscl/logout` link in `AppSidebar` that clears the app-scoped session on `smm.cscl.gg`.
- **`/` (Dashboard — Operational Summary):** Primary control center displaying `FAILED` and `PARTIAL` posts requiring immediate `Retry`, the upcoming 24-hour publication queue, and weekly publishing metrics with 30-second auto-refresh polling.
- **`/calendar` (Interactive Schedule Grid):** Lightweight week and month schedule grid reading `scheduledFor` and `publishedAt` with 3 category badges (`ANNOUNCEMENTS`, `STANDINGS`, `CS2_NEWS`) plus a `Sponsored` indicator badge (`isSponsored`), timezone selection (`Europe/Tallinn` / CET), and a quick `+` slot link navigating to `/posts/new?date=...` without heavy Drag-and-Drop or database migrations (Stage 4).
- **`/posts` (Post Archive & Registry):** Complete searchable compact registry table of all posts (including backfilled historical records; search covers `Post.title` and `PostTarget.content`) with status filter tabs, category (3 content categories + `Sponsored` filter) and platform filters, exemplar toggle (`isExemplar`), and a manual **Delta Sync** trigger button opening a `Dialog` modal that allows the operator to select target platforms, registered Discord channels (pre-selecting `backfill: true` channels while leaving `backfill: false` automated partner feeds unchecked by default), and sync date depth (`7d`, `30d`, or since `ARCHIVE_EPOCH_DATE`).
  - **Shipped (v2.11):** a card list with title/text search, status filters (All, Draft, Published, Needs attention), category, active-platform and `Sponsored` filters. The filter card uses Tailwind CSS v4 container queries (`@container` with `@xs`, `@md`, `@2xl`), so it adapts to its own width beside the 232px sidebar rather than to the viewport; status filters form a 2x2 grid on mobile; keyboard `Tab` order follows the natural DOM order; the `Sponsored` toggle uses the shared `Checkbox`. The exemplar toggle (Stage 4) and Delta Sync are planned, not shipped.
- **`/analytics` (Sponsor Analytics & Reports):** Aggregated metrics dashboard (views, likes, reactions + exact click counts synced from the main CSCL website tracker) filterable by category, sponsored integrations (`isSponsored = true`), specific partner channels (`PostTarget.channelKey`), and tournament dates for exporting reports.
- **`/posts/new` (Multi-Posting Constructor):** Primary workspace for creating posts:
  - **Shipped layout (v2.11, shared with `/posts/[id]`):** centered `max-w-4xl` container; a unified banner card whose full-size preview is a zero-dependency native HTML `<dialog>` (`banner-dialog.tsx`); the shared `Checkbox` (`checkbox.tsx`); and platform tab cards marked `Off` that can be clicked to enable and select the platform (on `/posts/new` and on `DRAFT` posts).
  - Category selector driven by the `POST_CATEGORIES` registry in `src/config/platforms.ts`; `ANNOUNCEMENTS`, `STANDINGS`, and `CS2_NEWS` are currently all active with `archived: false`, while the registry supports Config-as-Code `archived: true` when needed. Archived categories render at the bottom of the selector as `disabled` with an `(archived)` suffix and are rejected by Zod v4 for new/published posts while remaining in Prisma `enum PostCategory` for history. The independent **`Mark as sponsored`** checkbox (`Post.isSponsored`) and (planned, Stage 4) "Pre-fill from category exemplar" action accompany the selector. Under **Variant A flexible Discord channel selection**: changing `category` does NOT automatically uncheck the `DISCORD` platform tab; the form hook softly pre-selects the category's default active channel without overwriting manual overrides. In `DISCORD_CHANNELS`, `#league-standings` has `archived: true`, so `STANDINGS` falls back to `#announcements` with a Soft Warning. The active channels `announcements`, `cs2-news`, and partner `esea-latest-news` (`isSponsored: true`) are selectable on the `DISCORD` tab; archived `#league-standings` renders at the bottom of the dropdown as `disabled` with an `(archived)` suffix. Manually choosing a partner channel auto-checks `Mark as sponsored`; a non-blocking amber **Soft Warning** badge renders when the selected active channel belongs to another category or a partner channel is selected with `isSponsored = false`.
  - **Shared post envelope:** required **`title`** (1–100 chars in UI/Zod; dispatched to every selected platform — as a dedicated article heading field on `SITE` and as a formatted message header on Discord, Telegram, X, and FACEIT), dynamic Discord timestamp generator (planned, not yet shipped), and 0–1 banner uploader (PNG/JPG) featuring instant local preview via `URL.createObjectURL` (`URL.revokeObjectURL` cleanup on replacement/removal) and deferred direct `PUT` upload to Cloudflare R2 (S3) on Submit.
  - **Horizontal Platform Tabs Bar (`PostTarget`, 1:1 per active platform):** Because real CSCL posts ship with a banner image (triggering Telegram's 1024-char `sendPhoto` caption ceiling, FACEIT's 340-char / 3-line ceiling, X's 280-char plain-text ceiling, and per-platform tracking links), post body copy is stored per platform in `PostTarget.content`. Below the shared envelope, a single-row **Horizontal Platform Tabs Bar** renders all connected adapters from `ACTIVE_PLATFORMS` (pre-checked via Smart Defaults defined via a static config constant). Each tab header simultaneously displays an enable/disable checkbox, platform label, and reactive character/line counter (`evaluatePlatformLimits`, highlighting overflow warnings `⚠️` even on inactive tabs), with keyboard `ArrowLeft` / `ArrowRight` tab navigation (0 enabled platforms allowed for an envelope `DRAFT`; minimum 1 required for publishing or scheduling). Below the tab bar, a single full-width workspace renders the active tab's `textarea` (plus the active Discord channel selector from `DISCORD_CHANNELS` when `DISCORD` is selected, and optional platform metadata controls, keeping `PostTarget.content` as the sole database text column without `Post.content`).
  - **GitHub-Style `Write | Preview | Split (xl+)` Toggle, Dialect-Aware Mini-Toolbar & `?` Cheat-Sheet Popover (Stage 2, Task 2.4 — shared across `/posts/new` and `/posts/[id]`):** Per Zero-Bloat / YAGNI, heavy `contenteditable`/AST WYSIWYG editors (TipTap / Lexical) are deferred to the post-MVP backlog — native `<textarea>` (`PostTarget.content`) remains the sole text input in MVP, preserving 100% deterministic limit calculations in `evaluatePlatformLimits`, seamless `react-hook-form` (`useWatch`) integration, straightforward Vitest testing, and intact platform-specific tokens (such as `[label](<https://...>)` and `<t:...>` in Discord). The editor pane header embeds a `Write | Preview | Split` mode toggle (single-column GitHub-style tabs on mobile/narrow viewports plus an Overleaf-style `grid-cols-2` Split option on desktop `xl+`, reusing the exact same `<textarea>` and Preview components in ~15 lines of Tailwind without a separate Stage 4 task), a selection-wrapping mini-toolbar (`selectionStart` / `selectionEnd`: `B`, `I`, `Link`, `Code` adapting to the active tab's dialect — e.g., `<url>` for `DISCORD` vs standard `url` for `TELEGRAM`/`SITE`, and hidden completely on the plain-text `TWITTER` tab), and a contextual `?` `Popover` cheat-sheet summarizing supported markup, limits, and Discord channel/role Snowflake mention syntax (`<#channel_id>`, `<@&role_id>`) for the active platform. On the `DISCORD` tab, Task 2.4 also includes a soft Poka-Yoke warning when bare custom emoji shortcodes (`:name:`) appear without a full `<:name:id>` / `<a:name:id>` Snowflake tag (since Discord Incoming Webhooks do not resolve bare shortcodes), alongside a soft warning when Discord-only tags (`<#...>`, `<@&...>`, `<:name:id>`) remain pasted inside non-Discord platform tabs. Preview mode renders the assembled `title + text` per platform: `DISCORD`, `TELEGRAM`, and `SITE` via `react-markdown` (strictly without `rehype-raw`, handling Discord angle-bracket links and `SITE` sanitization rules); `TWITTER` as honest plain text (`whitespace-pre-wrap`) immediately exposing stray Markdown characters; and `FACEIT` with a visual Desktop-First "Read more" fold cutoff indicator (3 logical lines / 340 visible characters). Stage 6 extends the mini-toolbar with a 1-click short UTM link generator (`links.cscl.gg`) calling the CSCL Open API directly via a Server Action without cross-subdomain redirects or repeated SSO sign-in.
- **`/posts/[id]` (Post Inspector, Logs & Editor):** Full edit form for `DRAFT` (and, from Stage 3, `SCHEDULED`) posts; granular delivery status monitor, raw JSON API response viewer, and (planned, Stage 3) per-target `Retry` actions for `FAILED` targets. Once a post leaves `DRAFT` (`isLocked`), only the banner, the Discord `channelKey`, and the platform tab toggles lock; **both `category` and `isSponsored` (`Mark as sponsored`) remain editable on published posts** through `editPublishedPost` (changing `category` never moves the Discord channel; a newly picked category must not be archived). `isSponsored` syncs to the CSCL Open API `/articles` record as `sponsored`; `category` is stored in the Hub only and is not sent to any platform. The **Danger Zone** adds an amber **`Unpublish to Draft`** button (Task 2.3) next to **`Delete Post`** that removes published external posts concurrently via `Promise.allSettled` (`adapter.delete`) while retaining the MariaDB record, tab copy, and Cloudflare R2 banner, returning the post to `DRAFT` for rework. If any external delete fails, that target keeps its `externalId`, the post becomes `PARTIAL`, and running the action again retries only the remaining messages. For already published posts (`PUBLISHED`), supports dual-mode editing via saved `externalId`: in-place native editing (`NATIVE_EDIT` enabled by default for Discord, Telegram, and CSCL Website) and opt-in delete-and-repost replacement (`REPLACE_ON_EDIT` via an unchecked-by-default "Recreate post" checkbox for X/Twitter and FACEIT so that a paid X delete and the existing tweet's view counts are only given up on purpose). For already published posts (`PUBLISHED`), published platform tabs cannot be silently unchecked — removal requires an explicit "Delete post on platform" action (`adapter.delete(externalId)`). If that delete or **`Delete Post`** fails on a platform (e.g. Telegram refuses to delete messages older than 48 hours), the failed target keeps its `externalId` and offers a confirmed **`Remove from Hub only`** fallback that removes just the MariaDB target without contacting the platform, so the external post may still be live.
  - **Error and deletion flows (v2.11):** errors render in zoned inline `ErrorAlert` slots instead of floating toasts — `form` (save/publish), `delivery` (in Platform Delivery, prefixed with the platform name) and `danger` (Danger Zone) — one at a time. `Publish Now` asks for confirmation and shows an amber warning when no banner is attached. `deletePost` deletes all published messages concurrently with `Promise.allSettled`; if any delete fails, every other `PostTarget` row (including succeeded ones) is removed immediately and only the failed targets are retained. `Remove from Hub only` appears in Platform Delivery after a failed delete and detaches the target locally. A missing post renders the styled `src/app/(dashboard)/posts/[id]/not-found.tsx`.
- **`/settings` (Integrations & Diagnostics):** Pure Read-Only integration diagnostics screen (zero DB tables): monitoring the `POST_CATEGORIES` and `DISCORD_CHANNELS` Config-as-Code registries (all three categories `ANNOUNCEMENTS`, `STANDINGS`, and `CS2_NEWS` currently have `archived: false`; active Discord channels are `announcements`, `cs2-news`, and partner `esea-latest-news` (`isSponsored: true`), while `league-standings` is archived) and the Discord channel routing table mapping `channelKey` to Webhook / Channel ID, displaying archive and sponsorship metadata; checking `.env` credential presence (enforcing Zero Secrets), paired with a **Run Health Check** action (including `GET /me` against CSCL Open API to inspect scopes and remaining days on the 90-day `cscl_prod_...` key, Telegram `getMe`, and R2 connectivity).

---

## 3. Target Platforms & Constraints Matrix (Platform Registry)

| Platform         | Identifier | Character Limit                                     | Markdown Support                           | Max Media Files | Integration Method                             |
| :--------------- | :--------- | :-------------------------------------------------- | :----------------------------------------- | :-------------- | :--------------------------------------------- |
| **Discord**      | `DISCORD`  | 2000                                                | Yes (Discord MD + role pings & timestamps) | 10              | Discord Webhook / Bot REST API (multi-channel) |
| **Telegram**     | `TELEGRAM` | 4096 (1024 with media)                              | Yes (MarkdownV2 / HTML)                    | 10 (MediaGroup) | Telegram Bot HTTP API                          |
| **X (Twitter)**  | `TWITTER`  | 280                                                 | No (Plain text)                            | 4               | Buffer GraphQL (publish), X API v2 (delete)    |
| **FACEIT**       | `FACEIT`   | 340 (max 3 lines to prevent "Read more" truncation) | Yes                                        | 1               | FACEIT Organizer / Hub API                     |
| **CSCL Website** | `SITE`     | 2000                                                | Yes (Full MD)                              | 10              | CSCL Open API v1 (REST, Bearer key)            |

_Note (MVP Media Unification): The table above reflects hard external platform API ceilings. In the MVP, the editor UI and Zod v4 validation restrict each post to 0–1 universal banner image (PNG/JPG, natively supported across all 5 platforms without transcoding), while the database schema (`Post.mediaUrls: Json`, persisted as a JSON string array in MariaDB/MySQL and validated via Zod v4 as `string[]`) and `PublishPayload` contract retain `mediaUrls: string[]` for historical Backfill compatibility and future multi-image expansion without schema migrations._

**Adapter status (v2.11):** 4 of 5 platforms are in `ACTIVE_PLATFORMS`; `FACEIT` is not yet implemented.

- **`SITE` (`site.ts`):** CSCL Open API `/articles`, `NATIVE_EDIT`, 1:1 `isSponsored -> sponsored`. `category` and `isSponsored` stay unlocked on published posts.
- **`TWITTER` (`twitter.ts`):** hybrid — Buffer API publishes plain text `${title}\n\n${text}` (runs of blank lines collapsed) with the optional R2 banner; X API v2 `DELETE /2/tweets/:id` deletes, using OAuth 2.0 tokens in the git-ignored `.data/x-oauth.json` (bootstrapped by `scripts/x-auth.mjs`). `evaluatePlatformLimits` counts every URL as 23 characters (`t.co`).
- **`TELEGRAM` (`telegram.ts`):** deletion of messages older than 48h is verified by an existence probe (Section 7.1).

---

## 4. Approved Technology Stack (2026)

Engineered around the **Zero-Bloat Production Stack** principle — enterprise reliability without unnecessary infrastructure overhead:

- **Framework:** Next.js 16 (App Router, React Server Components, Server Actions; React Compiler & Cache Components disabled).
- **Language:** TypeScript 5+ (`strict: true`, `noUncheckedIndexedAccess: true`, zero `any` policy).
- **Database & ORM:** MariaDB 11 / MySQL + Prisma 7 (`provider = "mysql"` with `@prisma/adapter-mariadb` and `mariadb`, InnoDB ACID transactions, `FOR UPDATE SKIP LOCKED`, composite unique indexes, `@db.Text` for post bodies, and JSON storage for `mediaUrls`, API payloads, metrics, and metadata). Production connects to the pre-provisioned CSCL MariaDB schema (`~/app.env`); local development runs a parity MariaDB 11 container via `docker-compose.yml`.
- **Object Media Storage:** Cloudflare R2 + `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (direct client-side Presigned URL uploads without server-side Buffer proxying, providing public HTTPS media URLs across both localhost development and production).
- **Forms & Validation:** Zod v4 (end-to-end runtime validation) + `react-hook-form` (`useWatch`) + `@hookform/resolvers` for managing horizontal platform tabs, enable/disable checkboxes, and reactive character/line counters.
- **Styling & UI:** Tailwind CSS v4 (official CSCL brand tokens from `src/app/cscl.css` mapped to semantic tokens via `@theme inline` in `globals.css`, strict dark-only CSCL ecosystem theme) + `Inter` (Latin & Cyrillic, `tabular-nums` for counters and tables) and `Geist Mono` (IDs, codes, JSONB logs) via `next/font/google` + selective source primitives from `shadcn/ui` (`Calendar`, `Tabs`, `Dialog`, `Select`, `Popover`, `Badge`) + `react-markdown`.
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
├── scripts/
│   └── x-auth.mjs              # One-time X OAuth 2.0 PKCE login (npm run x:auth), writes .data/x-oauth.json (git-ignored)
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
    │   │   └── posts/[id]/not-found.tsx # Styled "Post not found" page
    │   └── api/
    │       └── health/route.ts # Application healthcheck endpoint
    ├── config/
    │   ├── env.ts              # Zod v4 validation for process.env (incremental YAGNI schema)
    │   └── platforms.ts        # Platform limits, categories, and Discord channel registry
    ├── modules/
    │   ├── posts/              # Server Actions, Zod v4 schemas, CRUD, exemplar queries, PostService (service.ts, Stage 5)
    │   └── scheduler/          # Atomic queue locking, Stale Lock Recovery, dispatcher
    ├── mcp/
    │   └── server.ts           # Local MCP server over PostService (Stage 5)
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
    │   └── editor/             # Post constructor, horizontal platform tabs (1:1), Live Preview (planned)
    │       ├── banner-dialog.tsx       # Native <dialog> full-size banner preview
    │       ├── checkbox.tsx            # Shared Checkbox and CheckIcon
    │       ├── error-alert.tsx         # Inline role="alert" error block
    │       ├── post-details-fields.tsx # Title, category and "Mark as sponsored"
    │       └── use-post-editor-form.ts # Shared react-hook-form (useWatch) editor state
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
  STANDINGS     // Archived #league-standings fallback; active routing falls back to #announcements
  CS2_NEWS      // Discord #cs2-news & general ecosystem updates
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
  isSponsored Boolean @default(false) // Orthogonal sponsor/commercial classification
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
  channelKey  String       @default("default") // Discord channel key or "default" for non-Discord targets
  metadata    Json?        // Platform-specific optional routing and integration metadata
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

- **Stage 2 (Post Inspector, Horizontal Platform Tabs & Full 5-Platform Omnichannel MVP):** Target Metadata & Sponsor Unification Migration (Task 2.2) adds `isSponsored Boolean @default(false)` to `Post`, narrows `PostCategory` to 3 content categories (`ANNOUNCEMENTS`, `STANDINGS`, `CS2_NEWS`), and adds `channelKey String @default("default")` (recording the target Discord channel key such as `announcements` or a partner channel like `esea-latest-news` for Stage 5 AI Few-Shot filtering and Stage 6 sponsor analytics) and `metadata Json?` to `PostTarget`, while **preserving** `@@unique([postId, platform])` (eliminating "+" multi-card duplication per platform per YAGNI).
- **Stage 3 (Scheduler Queue & Staff Identity Attribution):**
  - **Scheduler Migration (Task 3.2):** Extends `PostStatus` with `SCHEDULED` and `PROCESSING`; adds `scheduledFor DateTime?` and `@@index([status, scheduledFor])` to `Post`; adds `retryCount Int @default(0)` to `PostTarget`.
  - **Staff Attribution Migration (Task 3.3):** Adds `authorEmail String?` and `authorName String?` on `Post` (populated from upstream `X-Auth-Email` and `X-Auth-Name` headers without external `User` or `Session` tables).
- **Stage 4 (Production UX Polish, Exemplars & History Backfill):** Adds `isExemplar Boolean @default(false)` to `Post` (Task 4.1).
- **Stage 5 (AI Few-Shot):** Adds `aiPrompt String? @db.Text` and `@@index([category, isExemplar, status])` to `Post`.
- **Stage 6 (Short UTM Link Generator & Sponsor Analytics):** Adds `metrics Json?` to `PostTarget` (with generated short UTM links stored in `PostTarget.metadata.trackedUrls`, plus a targeted migration only if needed matching the Open API contract).

---

## 7. Core Engineering & Operational Mechanisms

### 7.1. Unified Social Adapter Contract (`SocialPlatformAdapter`)

Every module inside `src/services/social/` implements a strict contract with an enforced `AbortSignal.timeout(10000)`, `channelKey` routing support, and post-publication lifecycle methods by `externalId`:

- **`NATIVE_EDIT` Strategy (Discord, Telegram, CSCL Website):** The `edit()` method issues an in-place `PATCH`/edit request to update post text while preserving existing reactions, comments, and the original `externalId`.
- **`REPLACE_ON_EDIT` Strategy (X/Twitter, FACEIT):** Because tweets are not edited through the API and the FACEIT API does not support editing published text, updates execute only when explicitly checked by the operator via a `delete(externalId)` call followed by a fresh `publish(payload)` call, overwriting the new `externalId` in `PostTarget`.
- **X / Twitter Hybrid Transport (`twitter.ts`):** `publish` costs nothing on X: the banner is handed to `uploads.buffer.com` by its R2 URL (polling the `assets` query while processing), then Buffer `createPost` (`mode: shareNow`, `schedulingType: automatic`) posts it, and the Buffer post id is stored as `externalId`. `delete` reads the tweet id from that post's `externalLink` and calls X API v2 `DELETE /2/tweets/:id` (about $0.01 per call) with OAuth 2.0 user tokens, then removes the Buffer entry. Tokens come from the one-time PKCE login `npm run x:auth`, live in `X_OAUTH_TOKEN_PATH` (git-ignored, `0600`), and are refreshed one request at a time because each refresh token is single-use. `delete` returns `false` while the tweet may still be live (including while Buffer is still sending), so `externalId` is kept for a retry. The published text is plain `${title}\n\n${text}` with runs of blank lines collapsed, the R2 banner is optional, and the default `X_OAUTH_TOKEN_PATH` is `.data/x-oauth.json`.
- **Telegram >48h Delete Probe (`telegram.ts`):** when `deleteMessage` answers `message can't be deleted`, the adapter sends a no-op `editMessageReplyMarkup` to check whether the message still exists. `delete` returns `true` (idempotent success) only on an explicit "not found" answer, meaning it was already removed from the channel. Otherwise it returns `false`: the target is kept and `Remove from Hub only` becomes available.
- **Per-Platform Title, Text Formatting & `evaluatePlatformLimits` Counting:** `SITE` dispatches `title` and `text` as separate article fields; `site.ts` integrates with the official CSCL Open API (`Bearer cscl_...` auth, `{ status, payload }` envelope, and stable machine error `code` values) in two steps: the banner is uploaded as `multipart/form-data` to `/articles/images`, and the returned `cover` is sent with the Markdown-to-HTML body to `/articles` (raw HTML escaped; `PATCH` leaves the cover untouched), directly maps `post.isSponsored` to `sponsored` ("Mark as sponsored") 1:1, maps `#`/`##` to `<h2>` and `###` to `<h3>`, and implements `NATIVE_EDIT`. `DISCORD` assembles an H1 Markdown header `# ${title}\n\n${text}` (with a mandatory space after `#`, matching CSCL broadcasts that use `##` and `###` subheadings in the body; `<= 2000` chars). `TELEGRAM` assembles `**${title}**\n\n${text}` in the pure domain/preview formatter (`<= 1024` chars with photo / `<= 4096` text-only), with API-specific markup escaping handled inside `telegram.ts`. `TWITTER` assembles plain text `${title}\n\n${text}` without Markdown asterisks (`<= 280` chars, each `http(s)` URL counted as 23 characters per X's `t.co` rule, trailing sentence punctuation excluded). `FACEIT` follows a strict Desktop-First rule assembling single-newline `${title}\n${text}` (no blank line) to preserve the budget of up to 340 visible characters (after collapsing `[label](url)` -> `label`) and at most 3 logical lines before FACEIT's CSS `-webkit-line-clamp: 4` "Read more" truncation on desktop (~95% of CS2 players), deliberately omitting artificial mobile micro-limits per YAGNI. Validation and counters measure the final assembled string including `title`. Character accounting in `evaluatePlatformLimits` follows each platform's actual Markdown parsing stage: `DISCORD` measures the full raw Markdown payload (including `#`, `##` headings, list/quote markers, `<...>` brackets, and full `[label](url)` link syntax, all of which count toward Discord's strict 2000-character API limit); `TELEGRAM` (1024/4096-char ceiling enforced after `entities` parsing) and `FACEIT` (340-char / 3-line visual feed threshold before "Read more", where links also use `[label](url)`) measure effective rendered text length after collapsing `[label](url)` to visible label text and stripping formatting delimiters; `SITE` excludes the separate `title` field and counts visible text (links collapsed to their label, with `<...>` brackets, heading, list, quote, rule and emphasis markers stripped).

```ts
export type EditStrategy = "NATIVE_EDIT" | "REPLACE_ON_EDIT";

export interface PublishPayload {
  title?: string;
  text: string;
  mediaUrls: string[];
  channelKey: string;
  isSponsored?: boolean;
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

- **Registry-Driven Platform Tabs & 1:1 Platform Invariant (YAGNI):** The `/posts/new` constructor renders horizontal platform tabs strictly from implemented and registered adapters in `ACTIVE_PLATFORMS` (`src/config/platforms.ts` / `src/services/social/index.ts`) rather than the raw database `Platform` enum, enabling incremental one-by-one platform rollout without dead tabs. Both `POST_CATEGORIES` and `DISCORD_CHANNELS` use Config-as-Code `archived: boolean` flags in `src/config/platforms.ts` (Zod v4 rejects `archived: true` categories and channels for new/published posts, while preserving them in Prisma enums and DB queries; `PostTarget.channelKey` remains `VARCHAR(191)` so channel management could optionally move to a DB table in post-MVP without breaking historical records). Because each `Post` belongs to a single `PostCategory`, each post maps to at most one `PostTarget` per `Platform` (enforced via structured form state, Zod v4 validation, and `@@unique([postId, platform])` in MariaDB/MySQL without "+" multi-card or `useFieldArray` complexity). Logical `channelKey` values for Discord are validated against `DISCORD_CHANNELS` (rejecting unknown channel keys and `archived: true` channels for new/published posts while permitting active cross-category overrides surfaced via the UI Soft Warning). Channel webhook URLs are configured in `.env` via a single JSON dictionary variable `DISCORD_WEBHOOKS` (`Record<string, string>`, validated via Zod v4 in `src/config/env.ts`) with automatic fallback to `DISCORD_WEBHOOK_URL` (`webhooks[channelKey] ?? env.DISCORD_WEBHOOK_URL`). Adding or archiving Discord channels scales by adding one entry to `DISCORD_CHANNELS` in `src/config/platforms.ts` and one webhook URL in the server `.env` JSON string without database migrations or touching `env.ts`, `discord.ts`, or `ci.yml`.
- **Unified Timezone Standard:** All database timestamps are stored strictly in UTC, while the calendar and editor UI display times in the selected tournament timezone (e.g., CET/MSK) paired with a dynamic Discord timestamp generator.
- **Client-Side Media Pre-Validation & Deferred Submit Upload (0–1 Banner):** In the MVP, each post accepts 0–1 image strictly in PNG or JPG format (excluding WebP and client/server transcoding for 100% native compatibility across all 5 platform APIs, including Telegram and FACEIT), sized between 1 byte and 5 MB, verified client-side via binary file signatures (PNG/JPEG magic bytes). Prior to Submit, previews render locally via `URL.createObjectURL` (calling `URL.revokeObjectURL` on replacement), and form submission locks across the entire "direct `PUT` to Cloudflare R2 -> Server Action" sequence to prevent duplicate submissions and orphaned uploads from abandoned tabs.
- **Accidental Push Guard:** The "Publish Now" action requires confirmation to prevent accidental immediate publishing during weekly batch-scheduling sessions. Text-only posts (0 banners) are valid on all 5 platforms, so when no banner is attached the confirmation shows an amber `"No banner attached — publish text-only?"` note and stays 1-click.
- **Time-Window Clustering Backfill & Two-Tier Disaster Recovery:** The synchronization service fetches active posts from the fixed archive epoch date (`ARCHIVE_EPOCH_DATE` in `.env`) across registered channels flagged `backfill: true` (including archived `#league-standings` -> `STANDINGS` and partner channels like `#esea-latest-news` setting `isSponsored = true`, while skipping `backfill: false` third-party automated feed channels by default), the CSCL Website API (mapping `article.sponsored` 1:1 to `Post.isSponsored`), and Telegram JSON exports, normalizing timestamps to UTC. Cross-platform posts from the same day or +/-30-minute window are clustered into unified `Post` + `PostTarget` records (populating `Post.title` from the `SITE` article heading when present, or `null` for Discord/Telegram-only historical clusters) via idempotent `upsert` on `@@unique([platform, externalId])`, while `SCHEDULED` posts and `DRAFT`s are backed up daily via `mariadb-dump` to Cloudflare R2.
- **Orphaned Media Lifecycle (Cloudflare R2):** Deleting a post or replacing a banner in a `DRAFT` (Task 2.1) invokes `DeleteObjectCommand` strictly for media URLs matching the `R2_PUBLIC_URL` prefix that are not referenced by any other `Post` record (protecting external historical Backfill URLs). Deferred upload on Submit eliminates abandoned-tab bucket clutter, while rare partial failures between a completed R2 `PUT` and MariaDB/MySQL persistence remain a documented MVP trade-off (mitigable later via an R2 Lifecycle Rule).
- **CDN Media Previews:** Banners hosted on the public Cloudflare R2 CDN render via standard `<img>` elements rather than proxying through `next/image` optimization.

### 7.4. Source-Available Licensing, Documentation & GitHub CI/CD Updates

- **Proprietary Code Protection (Source-Available):** `package.json` enforces `"private": true` and `"license": "UNLICENSED"`, paired with a root `LICENSE` file (`Copyright (c) 2026 CSCL. All Rights Reserved.`).
- **Zero Secrets in Code Policy:** All API credentials, Discord webhook URLs, Cloudflare R2 keys, and database/socket environment variables live strictly in `.env` / `~/app.env` (excluded via `.gitignore`); only `.env.example` is committed.
- **Two-Tier Documentation:** This SRS & SAD specification lives in `docs/ARCHITECTURE.md` for deep technical review by engineering leads, while the root `README.md` serves as a visual product showcase featuring business impact metrics, architecture diagrams, and UI screenshots.
- **Continuous Deployment via GitHub:** `.github/workflows/ci.yml` enforces `npm run typecheck`, `npm run lint`, `npm test`, and `next build` before `.github/workflows/deploy.yml` deploys over SSH and runs `systemctl --user restart app`.

### 7.5. Non-Functional Requirements (NFR) & Server Actions Contract

- **Security:** Strict Server/Client module boundary (never import `db.ts`, `env.ts`, or `r2.ts` in `"use client"` components). Two-layer Zero-Trust security: upstream `nginx` Identity-Aware Proxy + Unix Domain Socket (`0660`, `UMask=0007`), paired with `src/lib/auth.ts` verifying `X-Auth-Email` and `X-Auth-Scopes` inside every Server Component and Server Action (including R2 Presigned `putUrl` generation; never branching on `X-Auth-Department`, explicitly rejecting empty `X-Auth-Scopes`), plus OWASP media upload signing (`signableHeaders: new Set(["content-type", "content-length"])`) and isomorphic `createPostSchema(r2PublicUrl)`.
- **Reliability & Data Integrity:** External API failure isolation (`Promise.allSettled`), strict `AbortSignal.timeout(10000)` timeouts, idempotency (`upsert` / `@@unique`), Stale Lock Recovery, UTC-only database timestamps, and ACID transactions for critical state mutations.
- **Maintainability & Efficiency (Zero-Bloat):** YAGNI, strict TypeScript (`noUncheckedIndexedAccess`, zero `any` and zero `as unknown as`), Adapter + Registry patterns, deliberate exclusion of unnecessary infrastructure (no Redis/BullMQ/Express), and direct client-side R2 uploads via Presigned URLs.
- **Observability & Unified Server Actions Contract:** Structured JSON logging (`src/lib/logger.ts`), persisted JSON `apiResponse` logs, and a standardized discriminated union `{ success: true; data: T } | { success: false; error: string }` across all Server Actions.

### 7.6. AI-Assisted Engineering Workflow & Governance

- **Portable Vendor-Agnostic Configuration:** Root `AGENTS.md` (60–100 lines: exact stack versions, explicit anti-legacy rules preventing outdated Next.js 14/15, Zod v3, and legacy Prisma Client patterns, verification commands, and a direct pointer to `docs/ARCHITECTURE.md` as Single Source of Truth) paired with `.github/agents/*.agent.md` (`Builder` and technical read-only `Reviewer` in Stages 1–2; `QA` added in Task 3.2).
- **Directory-Level Ownership Boundaries:**
  - **Delegated to Agents:** `src/components/**`, UI layouts, tables, forms, Zod schemas/DTOs, tests, log triage, and the server core: `prisma/**`, `src/lib/**` (`db.ts`, `auth.ts`, `logger.ts`), `server.mjs`, `src/services/**` (`r2.ts`, `media.ts`, social adapters), `src/modules/**` (Server Actions, scheduler), including `X-Auth-*` / `X-Auth-Scopes` RBAC, transactions, idempotency, and retries. Server core changes stay scoped to the requested task and are covered by Vitest.
  - **Off-Limits to Agents:** `.env` / `.env.*` (except the sanitized `.env.example`) and hand edits to `src/generated/**`.
  - **Manual Control:** `.github/workflows/**`, unless a task explicitly requests a change.
- **NFR & Context Hygiene:** Read-only restrictions on `Reviewer` are enforced technically via the `tools` allowlist; for write-capable agents, `.env`, DB/R2 secrets, and PII protection rely on IDE ignore exclusions and operational discipline. Unauthorized package installations and contract edits are strictly prohibited.

---

## 8. Implementation Roadmap (Walking Skeleton Approach)

### Stage 1: Walking Skeleton (DB + R2 Storage + Base UI/CRUD + Real Posting)

- **Task 1.1 (Bootstrap & Environment):** Next.js 16 (`strict` TS), initial Docker DB setup, incremental Zod v4 `src/config/env.ts`. _(Completed)_
- **Task 1.2 (Database Schema & Migration):** Stage 1 YAGNI `Post` and `PostTarget` models, unique constraints `@@unique([postId, platform])` and `@@unique([platform, externalId])`, initial migration, and `src/lib/db.ts`. _(Completed)_
- **Task 1.3 (Cloudflare R2 Media Service):** `src/services/storage/r2.ts` Presigned `PUT` URL generator. _(Completed)_
- **Task 1.4 (CSCL Design System & App Shell):** Official `src/app/cscl.css` + `@theme inline`, `Inter` / `Geist Mono`, responsive `(dashboard)` App Shell (`AppSidebar`). _(Completed)_
- **Task 1.4a (AI-Assisted Workflow, Vitest & CI Quality Gate):** Root `AGENTS.md`, `builder.agent.md` + read-only `reviewer.agent.md`, `vitest.config.mts`, `.github/workflows/ci.yml`. _(Completed)_
- **Task 1.4b (Base UI `/posts` & `/posts/new`, Server Actions CRUD, Deferred R2 Upload & Initial TDD Unit Tests):** Isomorphic `media.ts` (PNG/JPG magic bytes, 1 B – 5 MB), signed R2 headers, 11 Vitest unit tests, deferred R2 upload on Submit (`<img>`). _(Completed)_
- **Task 1.5a (Adapter Contract, Active Platform Registry, Schema Migration, MariaDB Alignment & First Adapter — Discord):** Align database infrastructure with CSCL PaaS MariaDB/MySQL (switching `docker-compose.yml` and Prisma 7 to `provider = "mysql"` with `@prisma/adapter-mariadb`, updating `Post.mediaUrls` to `Json`, and `PostTarget.content` to `String @db.Text`), implement `src/config/platforms.ts` (`# ${title}\n\n${text}` for Discord and `evaluatePlatformLimits`), define `SocialPlatformAdapter`, build `src/services/social/discord.ts` + factory `index.ts`, update `/posts/new` and `/posts` ("Save Draft" + confirmation-guarded "Publish Now"), verify live Discord sandbox publishing, and add Vitest coverage for `platforms.ts`. _(Completed)_
- **Task 1.5b (Incremental Second Adapter — Telegram):** Implement and register `telegram.ts` in `ACTIVE_PLATFORMS`, verify automatic tab/field surfacing in `/posts/new` (enforcing the 1024-char photo caption limit including formatted `title`), and verify live text + single-image publishing to a test Telegram channel. _(Completed)_

### Stage 2: Post Inspector, Horizontal Platform Tabs & 5-Platform Omnichannel MVP

- **Task 2.1 (Post Details `/posts/[id]`, JSONB `apiResponse` Inspector & Native Edit/Delete):** Build `/posts/[id]` for inspecting, editing, and deleting `DRAFT` posts, displaying per-target statuses and an expandable raw JSON `apiResponse` inspector (`Geist Mono`), supporting `NATIVE_EDIT` and deletion via `externalId` for Discord and Telegram, and executing safe Cloudflare R2 media cleanup via `DeleteObjectCommand`. _(Completed)_
- **Task 2.2 (Horizontal Platform Tabs, Smart Defaults, `POST_CATEGORIES` / `DISCORD_WEBHOOKS` Routing & Sponsor / `channelKey` Migration):** Apply the unified Prisma migration (adding `Post.isSponsored Boolean @default(false)`, narrowing `PostCategory` to `ANNOUNCEMENTS`, `STANDINGS`, `CS2_NEWS`, and adding `PostTarget.channelKey String @default("default")` and `metadata Json?`, preserving `@@unique([postId, platform])`), define `POST_CATEGORIES` and `DISCORD_CHANNELS` in `src/config/platforms.ts` using Config-as-Code `archived: boolean` flags (with Zod v4 rejecting `archived: true` categories and channels for new posts, while `PostTarget.channelKey` `VARCHAR(191)` enables future DB channel management without schema changes), configure `DISCORD_WEBHOOKS` JSON routing with `DISCORD_WEBHOOK_URL` fallback, extract shared `react-hook-form` (`useWatch`) state into a reusable hook under `src/components/editor/` shared across `/posts/new` and `/posts/[id]`, add independent `Mark as sponsored` checkbox, implement Variant A flexible `DISCORD_CHANNELS` selector on the `DISCORD` tab (soft category pre-selection, fallback to `#announcements` for `STANDINGS` without unchecking the tab, `disabled` archived channels and categories at the bottom of the list, auto-checking sponsored on partner channels, and non-blocking amber Soft Warning badge on category mismatch or unflagged partner channel), upgrade `/posts/new` to a single-screen Horizontal Platform Tabs Bar driven by `ACTIVE_PLATFORMS` with per-tab enable/disable checkboxes (0 enabled allowed for `DRAFT`, minimum 1 for publishing/scheduling) and reactive character/line counters visible across all tab headers simultaneously, and lock `channelKey` and banner once a post leaves `DRAFT`; keep `category` and `isSponsored` editable for published edits. _(Completed)_
- **Task 2.3 (Incremental CSCL Site, X & FACEIT Adapters, `REPLACE_ON_EDIT`, Field Locking & `Unpublish to Draft`)** — _In Progress: 4/5 platforms in `ACTIVE_PLATFORMS`, 209 Vitest tests across 9 files. Implementing `faceit.ts` is the sole remaining item before Task 2.4._
  **Scope:** Incrementally implement, register in `ACTIVE_PLATFORMS`, and verify the remaining production adapters one by one in separate atomic commits (`site.ts` integrating with CSCL Open API `/articles` with `NATIVE_EDIT` and mapping `post.isSponsored` to `sponsored`, `twitter.ts` as a Buffer publish + X API v2 delete hybrid, `faceit.ts`), add the opt-in `REPLACE_ON_EDIT` ("Recreate post" checkbox, unchecked by default) workflow on `/posts/[id]`, lock the `channelKey` field plus the banner once a post leaves `DRAFT`, while keeping `category` and `isSponsored` (`Mark as sponsored`) editable on published posts, and add the amber **`Unpublish to Draft`** button in Danger Zone on `/posts/[id]` to concurrently remove external posts via `Promise.allSettled` while keeping local content and returning the post to `DRAFT` (or `PARTIAL`, keeping the `externalId` of every target whose delete failed). Every adapter supports 0–1 banner, including text-only posts; the "Publish Now" confirmation flags a missing banner with the amber `"No banner attached — publish text-only?"` warning (Section 7.3).
- **Task 2.4 (GitHub-Style `Write | Preview | Split (xl+)` Toggle, Selection Mini-Toolbar & `?` Cheat-Sheet Popover on `/posts/new` & `/posts/[id]`):** Integrate `react-markdown` (strictly without `rehype-raw`) and a lightweight `Popover` primitive, adding a `Write | Preview | Split (xl+)` header mode toggle (single-column tabs on mobile/tablet and Overleaf-style `grid-cols-2` split on wide desktop screens), a dialect-aware selection-wrapping mini-toolbar (`selectionStart` / `selectionEnd`: `B`, `I`, `Link`, `Code`; hidden on plain-text `TWITTER`), a contextual `?` markup/limits cheat-sheet documenting Snowflake mention syntax (`<#channel_id>`, `<@&role_id>`), bare `:shortcode:` Poka-Yoke warning on `DISCORD`, soft warning for stray Discord-only tags (`<#...>`, `<@&...>`, `<:name:id>`) pasted into non-Discord tabs, and platform-accurate preview rendering of assembled `title + text` (Markdown preview for `DISCORD`/`TELEGRAM`/`SITE`, honest `whitespace-pre-wrap` plain text for `TWITTER`, and a visual Desktop-First 3-line / 340-visible-char "Read more" cutoff indicator for `FACEIT`).

### Stage 3: Scheduler Engine, CSCL PaaS Identity Guard & Production MVP Deployment

- **Task 3.1 (Custom JSON Logger):** Implement zero-dependency `src/lib/logger.ts` for scheduler events and API error tracking.
- **Task 3.2 (Scheduler Engine, In-Process Ticker, Granular Retry & QA Agent):** Extend schema with scheduler fields (`SCHEDULED`, `PROCESSING`, `scheduledFor`, `retryCount`), add schedule date/time UI, build `SchedulerService` (MariaDB InnoDB `FOR UPDATE SKIP LOCKED` or conditional `UPDATE`, Stale Lock Recovery, 60s ticker in `server.mjs`, `Promise.allSettled` retries), add per-target `Retry` on `/posts/[id]`, and introduce `.github/agents/qa.agent.md` to expand Vitest coverage across scheduler locking, Stale Lock Recovery, status aggregation, and all 5 mocked adapters.
- **Task 3.3 (CSCL Identity-Aware Proxy `X-Auth-*` Guard, Scope RBAC & Staff Attribution):** Add `authorEmail` and `authorName` on `Post`, implement `src/lib/auth.ts` (`decodeURIComponent` parsing of the 5 `X-Auth-*` headers, `X-Auth-Scopes` RBAC across all Server Components and Server Actions including R2 Presigned `putUrl` generation, dev fallback), and add `/__cscl/logout` to `AppSidebar`.
- **Task 3.4 (Unix Domain Socket Server `server.mjs`, `systemd --user` Deployment, Healthcheck, `mariadb-dump` Backups & CI/CD):** Implement `server.mjs` (`APP_SOCKET` with `0660` permissions and stale socket unlinking; `:3000` fallback in dev), `GET /api/health`, `systemd --user` `app.service` (`UMask=0007`, `Restart=always`, loading `~/app.env`), daily `mariadb-dump` backups to Cloudflare R2, and `.github/workflows/deploy.yml` gated behind `ci.yml`.

### Stage 4: Production UX Polish (Lightweight Schedule Grid, Exemplars & Diagnostics) & History Backfill

- **Task 4.1 (Exemplars `isExemplar` & Lightweight Schedule Grid `/calendar`):** Add `isExemplar Boolean @default(false)` to `Post` via Prisma migration (with toggle in `/posts`, without Slide-over Sheet or `+7d` post cloning) and build the lightweight `/calendar` schedule grid reading `scheduledFor` and `publishedAt` with 3 category badges plus a `Sponsored` badge and quick `+` slot links navigating to `/posts/new?date=...` without heavy Drag-and-Drop.
- **Task 4.2 (Read-Only Integration Diagnostics `/settings`):** Build the `/settings` page without the `AppSetting` table, displaying `.env` credential presence, the `POST_CATEGORIES` and `DISCORD_CHANNELS` registry tables (including `archived: true`), and a **Run Health Check** action (calling `GET /me` against CSCL Open API checking scopes & 90-day key expiry, Telegram `getMe`, and R2 connectivity).
- **Task 4.3 (Time-Window Clustered Backfill & Idempotent Sync):** Build `prisma/backfill.ts` and the shared Delta Sync service powering CLI execution and an interactive **Delta Sync** `Dialog` modal on `/posts` (allowing selection of target platforms, Discord channel checkboxes pre-filtered by `backfill: true`, and date window depth), clustering historical posts from `ARCHIVE_EPOCH_DATE` across Discord, Telegram JSON exports, and the CSCL Website API into unified `Post` + `PostTarget` records via idempotent `upsert` by `externalId` ahead of Stage 5 AI. Tracking links found in imported copy are kept in `PostTarget.metadata.trackedUrls`.

### Stage 5: Database-Driven Few-Shot AI Assistant

- **Task 5.1 (AI Service with DB Exemplar Lookup):** Extend schema with `aiPrompt String? @db.Text`, build `src/services/ai/` to query the 3 most recent `isExemplar: true` posts (loading `Post` along with its `PostTarget[]` records) for the selected category (`ANNOUNCEMENTS`, `STANDINGS`, `CS2_NEWS`) from MariaDB/MySQL and inject them as few-shot style examples; for sponsored partner posts (`isSponsored = true`), exemplar lookup additionally filters by `channelKey` so tone and copy from one sponsor do not bleed into another.
- **Task 5.2 (Multi-Format Editor Generation):** Add AI prompt modal on `/posts/new` populating `title` and platform-tailored `PostTarget.content` across active tabs (including Telegram `<= 1024` chars with caption, X `<= 280` chars plain text, and FACEIT `<= 340` chars / max 3 lines).
- **Task 5.3 (Shared `PostService`, `LlmDraftGenerator` & Local MCP Server):** Move post business logic out of the Server Actions into a framework-independent `src/modules/posts/service.ts` (`PostService`), put the Web UI draft generation behind `LlmDraftGenerator`, and add a local MCP server (`src/mcp/server.ts`) that reuses `PostService`. Generated content is always saved as a `DRAFT` for human review.

_Post-MVP note: **Tournament Playday Auto-Draft** — prepare playday `DRAFT`s automatically from tournament results, never publishing without human review._

### Stage 6: Short UTM Link Generator & Sponsor Analytics

- **Task 6.1 (Server-Side Short UTM Link Generator & Click Sync via CSCL Open API):** Connect the main CSCL website's UTM link shortener endpoint via a direct Server Action (1-second short UTM link generation inside the `smm.cscl.gg` editor without cross-subdomain redirects or repeated SSO sign-in), extend `PostTarget` with `metrics Json?` (plus any targeted migration if required by the tracker contract), and implement periodic click count polling. Each target's generated links are stored in `PostTarget.metadata.trackedUrls`, which click polling reads.
- **Task 6.2 (Zero-Cost Social Metrics Collector & `/analytics` Page):** Implement automated collection of views and reactions and build `/analytics` filterable across all sponsors via `isSponsored = true` and per individual partner channel via `PostTarget.channelKey` without a separate `Sponsor` table per YAGNI.
