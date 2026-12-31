# CSCL SMM Hub

[![CI Quality Gate](https://github.com/Winlanto/cscl-smm-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/Winlanto/cscl-smm-hub/actions/workflows/ci.yml)

CSCL SMM Hub is an internal social publishing and operations dashboard for the CSCL esports ecosystem. It centralizes cross-platform post creation, delivery status, editing, media storage, and operational oversight in a single zero-bloat application.

**Source-Available:** `UNLICENSED` — All Rights Reserved. Public source visibility is provided for engineering portfolio review; commercial copying is prohibited.

## Implemented Features

**Shipped on `main` — Stage 1, Tasks 2.1–2.2, and Task 2.3 in progress**

### Platform adapters (4 of 5 live)

| Platform | Integration | Editing a published post |
| :--- | :--- | :--- |
| Discord | Webhooks with multi-channel routing | `NATIVE_EDIT` |
| Telegram | Bot API with HTML formatting; existence probe for deletes older than 48h | `NATIVE_EDIT` |
| CSCL Website | CSCL Open API `/articles` | `NATIVE_EDIT` |
| X (Twitter) | Publish through the Buffer API, delete through X API v2 (OAuth 2.0) | `REPLACE_ON_EDIT` (opt-in "Recreate post") |

FACEIT is next and is not yet implemented.

### Editor and publishing

- **Categories and sponsorship:** 3 content categories plus an independent `isSponsored` flag, both editable after publishing.
- **Discord channel routing:** the category pre-selects a channel, which can be overridden (Variant A). Category mismatches and unflagged partner channels show a non-blocking Soft Warning.
- **Platform tabs:** one tab per platform with an enable toggle and live character/line counters.
- **Publish safety:** "Publish Now" asks for confirmation and warns when no banner is attached.
- **Banner:** direct browser `PUT` to Cloudflare R2 with signed `content-type` and `content-length`, PNG/JPEG magic-byte validation, reference-safe orphan cleanup, and a full-size preview in a native `<dialog>`.
- **Field locking:** after a post leaves `DRAFT`, the banner, Discord channel and platform toggles lock.

### Delivery and removal

- **Post Inspector (`/posts/[id]`):** per-platform delivery status, identifiers, timestamps and raw API responses.
- **Unpublish to Draft:** removes external posts and keeps the post, its text and banner. Targets that fail to delete keep their ID for a retry.
- **Delete Post:** deletes from all platforms concurrently; only failed targets are kept.
- **Remove from Hub only:** offered after a failed delete. It does not contact the platform, so the external post may still be live.
- **Inline errors:** shown in the section that caused them.

### Dashboard and registry

- **Dashboard (`/`):** post summary, recent posts, and which platforms are enabled or planned.
- **Post Registry (`/posts`):** title/text search with status, category, platform and sponsored filters, laid out with Tailwind CSS v4 `@container` queries.

### Engineering

- **209 unit/component tests** across 9 Vitest suites.
- **CI Quality Gate:** GitHub Actions runs lint, tests, build and typecheck.
- **AI-assisted workflow:** root `AGENTS.md` plus `Builder` and read-only `Reviewer` profiles.

## Tech Stack

| Area | Implemented technology |
| :--- | :--- |
| Framework | Next.js 16.4.6 App Router, React 19.3.0, React Server Components / Server Actions; React Compiler and Cache Components OFF |
| Language | TypeScript 5+ with `strict: true` and `noUncheckedIndexedAccess: true` |
| Database | MariaDB 11 with Prisma 7.10.1 (`prisma-client`, `@prisma/adapter-mariadb`, `mariadb`) |
| Storage | Cloudflare R2 via `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` |
| Validation & Forms | Zod v4.6.7 and `react-hook-form` |
| Styling | Tailwind CSS v4.3.3 with CSCL semantic brand tokens, `Inter`, and `Geist Mono` |
| Testing & CI | Vitest 5.1.2 and GitHub Actions |

## Roadmap (planned, not yet shipped)

- **Task 2.3 (remaining):** FACEIT adapter.
- **Task 2.4:** `Write | Preview | Split` editor toggle, formatting mini-toolbar and markup cheat-sheet.
- **Stage 3:** scheduler with granular retry and stale-lock recovery; Unix socket `server.mjs` behind CSCL nginx `X-Auth-*` SSO/RBAC.
- **Stage 4:** calendar, settings diagnostics, post exemplars, and history backfill / Delta Sync.
- **Stage 5:** Few-Shot AI assistant backed by exemplar posts.
- **Stage 6:** short UTM links and sponsor analytics.

## Local Quick Start

```bash
docker compose up -d
cp .env.example .env
npx prisma migrate dev
npx prisma generate
npm run dev
npm run check
```

### Environment variables

Validated at startup by [`src/config/env.ts`](./src/config/env.ts).

| Variables | Needed for |
| :--- | :--- |
| `NEXT_PUBLIC_APP_URL`, `DATABASE_URL` | Required |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL` | Required (banner storage) |
| `DISCORD_WEBHOOK_URL` | Required (fallback Discord webhook) |
| `DISCORD_WEBHOOKS` | Optional JSON map of channel key to webhook URL |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Required |
| `CSCL_OPEN_API_KEY` | CSCL Website publishing |
| `CSCL_OPEN_API_URL` | Optional API base URL override |
| `BUFFER_API_KEY`, `BUFFER_ORGANIZATION_ID`, `BUFFER_X_CHANNEL_ID` | X publishing |
| `X_CLIENT_ID`, `X_CLIENT_SECRET` | X deletion |
| `X_OAUTH_TOKEN_PATH` | Optional; defaults to `.data/x-oauth.json` |

### X (Twitter) authorization

To delete tweets, register `http://localhost:8787/callback` as a redirect URI in the X app, set `X_CLIENT_ID` and `X_CLIENT_SECRET`, then run once:

```bash
npm run x:auth
```

Open the printed URL and authorize. The tokens are saved to the git-ignored token file and refreshed by the app.

Architecture and implementation decisions are specified in [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md).
