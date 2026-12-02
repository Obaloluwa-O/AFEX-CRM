# AFEX-CRM — Project Documentation

> **A WhatsApp-based CRM for AFEX Africa**, built on the open-source
> [wacrm](https://github.com/ArnasDon/wacrm) template. It provides a shared
> inbox, contacts management, sales pipelines, broadcasts, no-code automations,
> and an AI reply assistant — all powered by the official WhatsApp Business API.

**Repository:** [github.com/Obaloluwa-O/AFEX-CRM](https://github.com/Obaloluwa-O/AFEX-CRM)
**Maintainer:** Oluokun Obaloluwa (`oobaloluwa4@gmail.com`)
**License:** MIT

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Tech Stack](#2-tech-stack)
3. [Architecture Overview](#3-architecture-overview)
4. [Folder Structure](#4-folder-structure)
5. [Features](#5-features)
6. [Database Schema](#6-database-schema)
7. [Authentication & Authorization](#7-authentication--authorization)
8. [WhatsApp Integration](#8-whatsapp-integration)
9. [Environment Variables](#9-environment-variables)
10. [Getting Started (Local Dev)](#10-getting-started-local-dev)
11. [Deployment](#11-deployment)
12. [API Reference](#12-api-reference)
13. [What Has Been Done So Far](#13-what-has-been-done-so-far)
14. [Known Considerations & Next Steps](#14-known-considerations--next-steps)

---

## 1. Project Overview

AFEX-CRM is a **self-hosted, WhatsApp-first CRM** designed for AFEX Africa's
customer relationship management. It allows the team to:

- **Receive and reply to WhatsApp messages** through a shared inbox
  (multiple agents, one phone number).
- **Manage contacts** with tags, custom fields, notes, and CSV import.
- **Track sales** through Kanban-style pipelines with deals linked to
  conversations.
- **Send broadcasts** using Meta-approved message templates with delivery
  and read tracking.
- **Automate workflows** with a visual no-code builder (triggers, conditions,
  actions, waits).
- **Draft replies with AI** (bring-your-own OpenAI or Anthropic key) and
  optionally enable auto-reply bots.

The app is a fork of the **wacrm** open-source template, customised and
deployed for AFEX Africa's needs. It runs on **Next.js 16** with
**Supabase** (Postgres + Auth + Storage) as the backend.

---

## 2. Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript | Server-rendered UI with client interactivity |
| **Styling** | Tailwind CSS v4, shadcn/ui components | Utility-first CSS, pre-built accessible components |
| **Backend / API** | Next.js Route Handlers (`src/app/api/`) | Server-side API endpoints (REST) |
| **Database** | Supabase (PostgreSQL) | Relational data, Row-Level Security (RLS) |
| **Auth** | Supabase Auth | Email/password sign-up, session management, password reset |
| **Storage** | Supabase Storage | Profile avatars, chat media (voice notes, images, documents) |
| **Real-time** | Supabase Realtime (WebSocket) | Live inbox updates, presence indicators, notifications |
| **WhatsApp** | Meta Cloud API (official) | Send/receive messages, templates, webhooks |
| **AI** | OpenAI / Anthropic (BYOK) | AI-drafted replies, auto-reply bot, knowledge base |
| **Encryption** | AES-256-GCM | WhatsApp access tokens and AI API keys encrypted at rest |
| **i18n** | next-intl | Multi-language support (EN, KO, PT, ES) |
| **Testing** | Vitest | Unit and integration tests |
| **Linting** | ESLint + Prettier | Code quality and formatting |

---

## 3. Architecture Overview

```mermaid
flowchart TD
    subgraph Client["Browser (React 19)"]
        UI["Dashboard / Inbox / Contacts / Pipelines"]
        RT["Supabase Realtime (WebSocket)"]
    end

    subgraph Server["Next.js 16 Server"]
        MW["Middleware (Auth Check)"]
        API["API Route Handlers"]
        WH["WhatsApp Webhook Handler"]
        ENG["Automation Engine"]
        AI["AI Reply Service"]
    end

    subgraph External["External Services"]
        SB["Supabase (Postgres + Auth + Storage)"]
        META["Meta Cloud API (WhatsApp)"]
        LLM["OpenAI / Anthropic"]
    end

    UI --> MW --> API
    UI <--> RT <--> SB
    API --> SB
    API --> META
    WH --> SB
    WH --> ENG
    META -->|"Webhook POST"| WH
    ENG --> META
    AI --> LLM
    API --> AI
```

### Request Flow

1. **Inbound WhatsApp messages** arrive as webhook POSTs from Meta →
   `/api/whatsapp/webhook` → validated (HMAC-SHA256) → stored in Supabase
   → triggers automations → Realtime pushes update to the inbox UI.
2. **Outbound messages** are composed in the inbox UI → POST to
   `/api/whatsapp/send` → sent via Meta Cloud API → status updates arrive
   back via webhook → reflected in the UI in real time.
3. **Auth** is handled by Supabase Auth. The Next.js middleware checks every
   request: unauthenticated users are redirected to `/login`; authenticated
   users on auth pages are redirected to `/dashboard`.

---

## 4. Folder Structure

```
AFEX-CRM/
├── .github/              # CI workflows, issue templates, security policy
├── docs/                 # In-repo documentation (auth, docker, API, etc.)
├── mcp-server/           # Model Context Protocol server (AI assistant integration)
├── messages/             # i18n translation files (en.json, ko.json, pt.json, es.json)
├── public/               # Static assets (favicons, images)
├── src/
│   ├── app/
│   │   ├── (auth)/       # Auth pages (login, signup, forgot-password, reset-password)
│   │   ├── (dashboard)/  # Protected pages (dashboard, inbox, contacts, pipelines,
│   │   │                 #   broadcasts, automations, flows, settings, notifications)
│   │   ├── api/          # API route handlers
│   │   │   ├── account/  #   Account management (members, invitations, API keys)
│   │   │   ├── ai/       #   AI reply, auto-reply, knowledge base, playground
│   │   │   ├── automations/ # Automation CRUD + engine + cron
│   │   │   ├── contacts/ #   Contact CRUD + tags
│   │   │   ├── flows/    #   Visual flow builder CRUD + activation + cron
│   │   │   ├── v1/       #   Public REST API (contacts, conversations, messages,
│   │   │   │             #     broadcasts, webhooks)
│   │   │   ├── whatsapp/ #   WhatsApp config, send, broadcast, templates, webhook,
│   │   │   │             #     health, media, reactions
│   │   │   └── ...
│   │   ├── auth/         # Auth callback (email verification / password reset)
│   │   └── join/         # Team invitation redemption
│   ├── components/       # React components organised by feature
│   │   ├── ui/           #   Base UI components (shadcn/ui)
│   │   ├── inbox/        #   Shared inbox (conversation list, message thread, composer)
│   │   ├── contacts/     #   Contact list, detail, import
│   │   ├── pipelines/    #   Kanban board, deal cards
│   │   ├── broadcasts/   #   Broadcast creation, recipient list, tracking
│   │   ├── automations/  #   Automation builder, step editor
│   │   ├── flows/        #   Visual flow canvas (React Flow / XYFlow)
│   │   ├── dashboard/    #   Overview charts, activity feed, health chip
│   │   ├── settings/     #   WhatsApp config, team, API keys, AI, appearance
│   │   └── ...
│   ├── hooks/            # Custom React hooks (auth, realtime, presence, theme, etc.)
│   ├── lib/              # Server and shared utilities
│   │   ├── auth/         #   Account, roles, invitations, API context
│   │   ├── ai/           #   AI provider abstraction, knowledge base, embeddings
│   │   ├── whatsapp/     #   Meta API client, webhook parsing, signature verification
│   │   ├── supabase/     #   Supabase client (browser + server)
│   │   └── ...
│   ├── types/            # TypeScript type definitions
│   └── middleware.ts     # Auth guard (redirects unauthenticated users)
├── supabase/
│   └── migrations/       # 60+ numbered SQL migrations (schema, RLS, functions)
├── .env.local            # Environment variables (secrets — NOT committed to Git)
├── docker-compose.yml    # Docker deployment config
├── Dockerfile            # Production container build
├── next.config.ts        # Next.js configuration
├── package.json          # Dependencies and scripts
└── tsconfig.json         # TypeScript configuration
```

---

## 5. Features

### 5.1 Shared Inbox
- Real-time WhatsApp messaging with multiple agents on one number.
- Conversation status: **open**, **pending**, **closed**.
- Agent assignment, internal notes, unread counts.
- Message types: text, image, document, audio, video, location, templates,
  interactive buttons/lists.
- Message reactions (emoji), reply quoting, delivery/read receipts.
- Voice note recording (via Opus recorder).

### 5.2 Contacts
- Full contact management with phone, email, company, avatar.
- **Tags** for segmentation (colour-coded).
- **Custom fields** (text, number, date, dropdown — defined per account).
- **Notes** per contact.
- Phone deduplication (normalised digits, unique per account).
- WhatsApp business-scoped user ID tracking.

### 5.3 Sales Pipelines
- Kanban board with drag-and-drop deals.
- Multiple pipelines, each with custom stages (name, colour, position).
- Deals linked to contacts and conversations.
- Deal values with configurable currency.
- Deal status: **open**, **won**, **lost**.

### 5.4 Broadcasts
- Mass messaging using Meta-approved **message templates**.
- Per-recipient variable substitution (e.g., `{{1}}` = contact name).
- Audience filtering by tags.
- Delivery tracking: sent → delivered → read → replied → failed.
- Resume capability (pick up where a failed broadcast left off).
- Delivery locking to prevent duplicate sends.

### 5.5 Message Templates
- Create, edit, and submit templates to Meta for approval.
- Categories: Marketing, Utility, Authentication.
- Header types: text, image, video, document.
- Button types: quick reply, URL, phone number, copy code.
- Status tracking: Draft → Pending → Approved / Rejected.
- Sync templates from Meta.

### 5.6 No-Code Automations
- **Triggers:** new message, first inbound, keyword match, new contact,
  conversation assigned, tag added, time-based (cron), interactive reply.
- **Actions:** send message, send buttons/list, send template, add/remove
  tag, assign conversation, update contact field, create deal, wait, condition
  branch, send webhook, close conversation.
- Execution logging with per-step status.
- Duplicate automation support.

### 5.7 Visual Flows (Advanced Automations)
- Node-based visual flow builder (powered by React Flow / XYFlow).
- Flow templates for common patterns.
- Run history and debugging.
- Activation/deactivation toggle.

### 5.8 AI Reply Assistant
- **Bring-your-own-key** (OpenAI or Anthropic, stored AES-256-GCM encrypted).
- One-click AI-drafted replies in the inbox.
- **Auto-reply bot** with per-conversation reply cap and human handoff.
- **Knowledge base** — FAQs, policies, product docs fed to the model.
  Hybrid retrieval: Postgres full-text search, or semantic search with
  pgvector when an embeddings key is set.
- AI playground for testing prompts.
- OpenAI-compatible provider support (Ollama, vLLM, etc.).

### 5.9 Team Accounts
- **Roles:** Owner, Admin, Agent, Viewer — hierarchical permissions.
- Invite teammates by shareable link (token-based, expiring).
- Ownership transfer.
- Member presence indicators (online/offline).
- Role-gated UI: settings editing, member management, etc.

### 5.10 Dashboard
- Real-time overview: response times, daily message volume, pipeline value.
- WhatsApp connection health chip.
- Activity feed across all modules.

### 5.11 Notifications
- In-app notifications (e.g., conversation assigned to you).
- Browser push notification support.
- Unread notification count in sidebar.

### 5.12 Public REST API (`/api/v1`)
- Scoped, revocable API keys (created in Settings → API Keys).
- Endpoints: contacts, conversations, messages, broadcasts, webhooks.
- See [docs/public-api.md](./public-api.md) for full reference.

### 5.13 MCP Server
- Model Context Protocol server for AI assistant integration (Claude, Cursor).
- Read-only by default, opt-in writes.
- See [docs/mcp.md](./mcp.md) and [`mcp-server/`](../mcp-server/).

---

## 6. Database Schema

The database is managed through **61 sequential SQL migrations** in
`supabase/migrations/`. Key tables:

| Table | Purpose |
|-------|---------|
| `profiles` | User profiles (name, email, avatar, account membership) |
| `accounts` | Multi-user account (team) entities |
| `account_members` | User ↔ Account membership with role |
| `account_invitations` | Pending invite links (hashed tokens) |
| `contacts` | Customer contact records |
| `tags` / `contact_tags` | Segmentation tags |
| `custom_fields` / `contact_custom_values` | Per-account custom fields |
| `contact_notes` | Internal notes on contacts |
| `conversations` | WhatsApp conversation threads |
| `messages` | Individual messages (inbound + outbound) |
| `message_reactions` | Emoji reactions on messages |
| `whatsapp_config` | Per-account WhatsApp API credentials (encrypted) |
| `message_templates` | Meta-approved message templates |
| `pipelines` / `pipeline_stages` / `deals` | Sales pipeline data |
| `broadcasts` / `broadcast_recipients` | Mass messaging campaigns |
| `automations` / `automation_steps` / `automation_logs` | Automation rules |
| `flows` / `flow_runs` | Visual flow definitions and execution history |
| `notifications` | In-app notifications |
| `api_keys` | Public API authentication keys (hashed) |
| `webhook_endpoints` | Outbound webhook configurations |
| `ai_config` | Per-account AI provider settings (encrypted keys) |
| `ai_knowledge` | Knowledge base articles for AI context |
| `quick_replies` | Reusable message snippets (text or interactive) |

> [!NOTE]
> Every table uses **Row-Level Security (RLS)** to ensure data isolation
> between accounts. The `SUPABASE_SERVICE_ROLE_KEY` bypasses RLS and is
> used only by server-side routes (webhook handler, automation engine,
> public API auth path).

---

## 7. Authentication & Authorization

### Sign-Up / Sign-In Flow
1. User signs up at `/signup` → Supabase Auth creates the user → confirmation
   email sent → user clicks link → `/auth/callback` exchanges the code for
   a session → redirected to `/dashboard`.
2. Sign-in at `/login` → Supabase Auth verifies credentials → session cookie set.
3. Password reset via `/forgot-password` → email link → `/reset-password`.

### Middleware
The Next.js middleware (`src/middleware.ts`) runs on every request:
- **Protected routes** (`/dashboard`, `/inbox`, `/contacts`, etc.):
  redirects to `/login` if unauthenticated.
- **Auth routes** (`/login`, `/signup`): redirects to `/dashboard` if already
  signed in.
- **API routes** (`/api/whatsapp/*` except `/webhook`): returns 401 if
  unauthenticated.

### Role-Based Access
Four roles in descending privilege: **Owner** → **Admin** → **Agent** → **Viewer**.

| Capability | Owner | Admin | Agent | Viewer |
|-----------|-------|-------|-------|--------|
| View inbox & contacts | ✅ | ✅ | ✅ | ✅ |
| Send messages | ✅ | ✅ | ✅ | ❌ |
| Manage settings / WhatsApp config | ✅ | ✅ | ❌ | ❌ |
| Invite / remove members | ✅ | ✅ | ❌ | ❌ |
| Transfer ownership | ✅ | ❌ | ❌ | ❌ |

---

## 8. WhatsApp Integration

### How It Works
1. **Configure** in Settings → WhatsApp: paste your Phone Number ID, WABA ID,
   and permanent System User access token (from Meta Business Settings).
2. **Register** the phone number with the Cloud API (enter your 2-step
   verification PIN if required).
3. **Subscribe** the WABA to your Meta App so webhooks are delivered.
4. **Set the webhook URL** in Meta for Developers to:
   `https://<your-domain>/api/whatsapp/webhook`

### Webhook Processing
- **Signature verification:** every inbound POST is verified against
  `META_APP_SECRET` using HMAC-SHA256.
- **Message handling:** inbound messages are parsed, stored in the
  `messages` table, and trigger the automation engine.
- **Status updates:** delivery receipts (sent, delivered, read, failed)
  update message and broadcast-recipient rows.

### Media Handling
- Inbound media is optionally mirrored to Supabase Storage (`chat-media`
  bucket) so attachments survive Meta's ~30-day retention.
- Outbound media is uploaded to Supabase Storage and served via signed URLs.

### Multi-WABA Support
If multiple WhatsApp Business Accounts exist under different Meta Apps,
`META_APP_SECRET` accepts a comma-separated list of secrets.
See [docs/multi-waba.md](./multi-waba.md).

---

## 9. Environment Variables

All secrets live in `.env.local` (Git-ignored). Key variables:

| Variable | Required | Purpose |
|----------|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | Supabase anonymous (public) key |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Supabase service-role key (bypasses RLS) |
| `ENCRYPTION_KEY` | ✅ | 64 hex chars (AES-256-GCM) for token encryption |
| `META_APP_SECRET` | ✅ | Meta App Secret for webhook HMAC verification |
| `NEXT_PUBLIC_SITE_URL` | Recommended | Canonical deployment URL |
| `NEXT_PUBLIC_APP_LOCALE` | Optional | UI language (`en`, `ko`, `pt`, `es`) |
| `META_APP_ID` | Optional | Required for image-header template uploads |
| `AUTOMATION_CRON_SECRET` | Optional | Protects the automation cron endpoint |

> [!CAUTION]
> **Never commit `.env.local` to Git.** It contains your Supabase
> service-role key, encryption key, and Meta App Secret. The `.gitignore`
> already excludes `.env*` files.

---

## 10. Getting Started (Local Dev)

### Prerequisites
- **Node.js** ≥ 22.12.0
- **npm** (bundled with Node)
- A **Supabase** project (free tier works)
- A **Meta for Developers** app with WhatsApp Business API access

### Steps

```bash
# 1. Clone the repository
git clone https://github.com/Obaloluwa-O/AFEX-CRM.git
cd AFEX-CRM

# 2. Install dependencies
npm install

# 3. Configure environment variables
#    Copy the example and fill in your Supabase + Meta credentials:
cp .env.local.example .env.local   # or create .env.local manually

# 4. Run Supabase migrations
#    In your Supabase Dashboard → SQL Editor, run each migration in
#    supabase/migrations/ in order (001 → 061). Or use the Supabase CLI:
#    supabase db push

# 5. Start the dev server
npm run dev
```

Open **http://localhost:3000** → Sign up → Configure WhatsApp in Settings.

### Useful Commands

| Command | Purpose |
|---------|---------|
| `npm run dev` | Start dev server (with Turbopack) |
| `npm run build` | Production build |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | TypeScript type checking |
| `npm run format` | Format code with Prettier |
| `npm run test` | Run tests (Vitest) |

### Exposing Localhost for Webhooks (ngrok)

WhatsApp webhooks require a public HTTPS URL. For local development:

```bash
ngrok http 3000
```

Copy the `https://*.ngrok-free.dev` URL and set it as the webhook URL in
Meta for Developers → WhatsApp → Configuration → Callback URL:
`https://<ngrok-url>/api/whatsapp/webhook`

---

## 11. Deployment

### Docker

```bash
docker compose up --build
```

The container listens on port 3000 (configurable via `HOST_PORT` env var).
See [docs/docker.md](./docker.md) for details.

### Other Platforms

The app runs anywhere Node.js does: **Hostinger** (recommended by upstream),
**Vercel**, **Railway**, **DigitalOcean App Platform**, or any VPS.
Key requirements:
- Node.js ≥ 22.12
- Environment variables set on the host
- Public HTTPS URL for the WhatsApp webhook

---

## 12. API Reference

### Internal API (`/api/`)
Used by the app's own frontend. Authenticated via Supabase session cookies.

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/whatsapp/webhook` | GET/POST | WhatsApp webhook (verification + events) |
| `/api/whatsapp/send` | POST | Send a WhatsApp message |
| `/api/whatsapp/config` | GET/POST | Read/save WhatsApp configuration |
| `/api/whatsapp/health` | GET | Test API connection status |
| `/api/whatsapp/broadcast` | POST | Start a broadcast |
| `/api/whatsapp/templates/*` | Various | Template CRUD + sync + submit |
| `/api/contacts` | GET/POST | Contact list + create |
| `/api/contacts/[id]` | GET/PUT/DELETE | Contact detail |
| `/api/automations` | GET/POST | Automation CRUD |
| `/api/automations/engine` | POST | Trigger automation engine |
| `/api/flows/*` | Various | Flow CRUD + activation + runs |
| `/api/ai/*` | Various | AI draft, auto-reply, config, knowledge base |
| `/api/account/*` | Various | Members, invitations, API keys, ownership |
| `/api/quick-replies` | GET/POST | Quick reply snippets |

### Public API (`/api/v1/`)
Authenticated via API keys (created in Settings → API Keys). Intended for
external integrations and custom automations.

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/v1/me` | GET | Current API key info |
| `/api/v1/contacts` | GET/POST | List/create contacts |
| `/api/v1/contacts/[id]` | GET/PUT/DELETE | Contact detail |
| `/api/v1/conversations` | GET | List conversations |
| `/api/v1/conversations/[id]` | GET | Conversation detail |
| `/api/v1/conversations/[id]/messages` | GET | Conversation messages |
| `/api/v1/messages` | POST | Send a message |
| `/api/v1/broadcasts` | GET/POST | List/create broadcasts |
| `/api/v1/broadcasts/[id]` | GET | Broadcast detail |
| `/api/v1/webhooks` | GET/POST | Outbound webhook CRUD |
| `/api/v1/webhooks/[id]` | PUT/DELETE | Webhook detail |

See [docs/public-api.md](./public-api.md) for full request/response schemas.

---

## 13. What Has Been Done So Far

### Infrastructure Setup
- ✅ Cloned and configured the wacrm template as AFEX-CRM.
- ✅ Set up **Supabase** project (`hcgnwrxvksdlsqtloscf.supabase.co`) with
  all 61 database migrations applied.
- ✅ Configured `.env.local` with Supabase keys, encryption key, and Meta
  App Secret.
- ✅ Local dev server running on **http://localhost:3000** via `npm run dev`.

### WhatsApp Integration
- ✅ Connected to **Meta Cloud API** (WhatsApp Business API).
- ✅ Configured webhook endpoint via **ngrok** tunnel for local development.
- ✅ Converted from test phone number to a real phone number on Meta.
- ✅ Phone Number ID updated in app Settings → WhatsApp.

### Code Management
- ✅ **Git** installed and configured (`Oluokun Obaloluwa` / `oobaloluwa4@gmail.com`).
- ✅ **GitHub CLI** (`gh`) installed and authenticated as `Obaloluwa-O`.
- ✅ All code pushed to **https://github.com/Obaloluwa-O/AFEX-CRM** (main branch,
  652 files, initial commit `eb0517e`).
- ✅ `.env.local` excluded from Git (secrets protected).

### Account Setup
- ✅ User account created in the CRM app (`ooluokun@afex.africa`).

---

## 14. Known Considerations & Next Steps

### Configuration
- [ ] Update `NEXT_PUBLIC_SITE_URL` in `.env.local` from `https://crm.example.com`
  to the actual production domain (affects invite links, auth email redirects).
- [ ] Configure Supabase **Authentication → URL Configuration → Redirect URLs**
  to include the production domain (`https://<domain>/**`).
- [ ] Set up `AUTOMATION_CRON_SECRET` if using Wait steps in automations.

### Deployment
- [ ] Choose a production hosting platform and deploy.
- [ ] Set up a permanent public URL (replace ngrok for production).
- [ ] Configure the WhatsApp webhook URL in Meta to point at the production domain.
- [ ] Set up SSL certificate (required for WhatsApp webhooks).

### Security
- [ ] Rotate the `ENCRYPTION_KEY` if the current one was used in development
  (all encrypted tokens will need re-saving).
- [ ] Consider switching CSP from `Report-Only` to enforcing mode after
  verifying no violations.

### Operational
- [ ] Set up monitoring/alerting for the webhook endpoint.
- [ ] Configure email delivery for auth emails (Supabase default or custom SMTP).
- [ ] Set up database backups (Supabase handles this on hosted plans).

---

> [!TIP]
> For detailed troubleshooting of WhatsApp connection issues, see
> [docs/whatsapp-connection-troubleshooting.md](./whatsapp-connection-troubleshooting.md).
> For auth email configuration, see [docs/auth-emails.md](./auth-emails.md).
