# Slice 1: Stack Research

## Research Summary

This document analyzes the best FREE technology stack for the LinkedIn Content Manager, evaluating options across database, backend, scheduling, LinkedIn API, frontend, and storage.

---

## 1. Database Decision: SQLite

### Options Evaluated

| Option | Pros | Cons | Cost |
|--------|------|------|------|
| **SQLite** | Zero config, file-based, ACID compliant, single file backup | Not for high concurrency, no built-in replication | FREE |
| PostgreSQL | Full-featured, concurrent connections, JSON support | Requires installation, config, maintenance | FREE (self-hosted) |
| JSON files | Simple, human-readable | No ACID, corruption risk, manual querying | FREE |

### Decision: SQLite

**Rationale:**
- Single-user application (one person managing their LinkedIn)
- No concurrent write scenarios expected
- File-based = trivial backups (copy one file)
- Zero configuration = easier setup
- ACID compliance = data integrity for scheduled posts
- Better-than-JSON querying with SQL

**When to reconsider:** If scaling to multiple users or high-frequency operations.

---

## 2. Backend Decision: Node.js + Express + TypeScript

### Options Evaluated

| Option | Pros | Cons | Cost |
|--------|------|------|------|
| **Node.js/Express** | Massive ecosystem, native JSON, same language as frontend | Callback hell (mitigated by async/await) | FREE |
| Python/FastAPI | Modern async, automatic OpenAPI docs | Another language to maintain | FREE |
| Deno | Secure by default, modern stdlib | Smaller ecosystem, newer | FREE |

### Decision: Node.js + Express + TypeScript

**Rationale:**
- LinkedIn API integration libraries are mature in Node.js
- `node-cron` for scheduling is battle-tested
- TypeScript provides type safety without runtime overhead
- Single language stack (if adding web UI later)
- Easier deployment (just `npm install`)

**Key Dependencies:**
- `express` - Web framework
- `better-sqlite3` - Fast SQLite driver (synchronous = simpler)
- `node-cron` - Cron scheduling
- `axios` - HTTP client for LinkedIn API
- `dotenv` - Environment configuration

---

## 3. Scheduling Decision: node-cron

### Options Evaluated

| Option | Pros | Cons | Cost |
|--------|------|------|------|
| **node-cron** | In-process, simple API, no external deps | Tied to process lifecycle | FREE |
| System crontab | Process-independent, system-level | Requires cron setup, harder to debug | FREE |
| Bull + Redis | Persistent queue, retries, monitoring | Requires Redis (extra service) | FREE (but +Redis) |

### Decision: node-cron

**Rationale:**
- Simplest solution for single-instance deployment
- No external service dependencies (no Redis needed)
- In-process scheduling = easier to debug and monitor
- Sufficient for personal use (not enterprise scale)
- Can add persistence layer later if needed

**Implementation Strategy:**
- Cron job runs every minute to check for due posts
- Posts marked with `scheduled_at` timestamp
- When `scheduled_at <= now()` and `status = 'scheduled'` → publish
- Failed posts retry 3 times with exponential backoff

---

## 4. LinkedIn API Decision: OAuth 2.0 + REST API

### API Overview

LinkedIn offers several API products:

| Product | Use Case | Cost | Notes |
|---------|----------|------|-------|
| **Share API** | Create posts on behalf of user | FREE | Requires OAuth 2.0 |
| Marketing API | Ads, campaigns | PAID | Not needed |
| Consumer API | Basic profile | Limited | Deprecated |

### Decision: Share API (OAuth 2.0)

**Rationale:**
- Free tier sufficient for personal content management
- OAuth 2.0 is standard, well-documented
- Can post text, images, and articles

**OAuth Flow Requirements:**
1. Register app at https://www.linkedin.com/developers/apps
2. Get Client ID and Client Secret
3. Implement OAuth 2.0 authorization code flow
4. Store access token (short-lived) and refresh token (long-lived)
5. Refresh access token before expiry (60 days)

**Rate Limits (Free Tier):**
- 500 API calls per day per user
- 100 posts per user per day
- Sufficient for personal use

**Token Management:**
- Access tokens valid for 60 minutes
- Refresh tokens valid for 60 days (extendable)
- Must implement token refresh logic

---

## 5. Frontend Decision: CLI + Chat Interface

### Options Evaluated

| Option | Pros | Cons | Cost |
|--------|------|------|------|
| **CLI + Chat** | Fastest to build, no hosting, natural language | Learning curve for commands | FREE |
| Web UI | Visual, intuitive | Requires hosting, more complex | FREE (self-hosted) |
| Desktop app | Native feel | Complex build, distribution | FREE |

### Decision: CLI + Chat Interface

**Rationale:**
- Primary interaction via natural language commands
- No web server needed for UI
- Can add web UI later if needed
- Focus on core functionality first

**Interface Design:**
```
# Examples of chat commands
"schedule a post about AI trends for tomorrow at 9am"
"show me my scheduled posts"
"create a draft about my new project"
"what's my posting analytics for last week?"
```

---

## 6. Storage Decision: Local Filesystem

### Options Evaluated

| Option | Pros | Cons | Cost |
|--------|------|------|------|
| **Local filesystem** | Zero cost, full control, offline | No automatic backup | FREE |
| Cloud storage (S3) | Durable, accessible | Costs money, requires setup | PAID |
| Free cloud (Dropbox API) | Automatic sync | API limits, complexity | FREE (limited) |

### Decision: Local Filesystem with Optional Backup

**Rationale:**
- SQLite database stored locally
- Media attachments (images) stored in `uploads/` directory
- User can back up entire directory to their preferred cloud
- No external dependencies

**Directory Structure:**
```
linkedin-content-manager/
├── data/
│   └── content.db          # SQLite database
├── uploads/
│   └── 2024/03/20/         # Organized by date
│       └── image.png
├── config/
│   └── .env                # Environment variables
└── logs/
    └── app.log             # Application logs
```

---

## Final Stack Summary

| Component | Choice | Reason |
|-----------|--------|--------|
| **Database** | SQLite | Zero config, ACID, file-based |
| **Backend** | Node.js + Express + TypeScript | Ecosystem, LinkedIn libs, type safety |
| **Scheduling** | node-cron | In-process, simple, no deps |
| **LinkedIn API** | OAuth 2.0 Share API | Free, sufficient for personal use |
| **Interface** | CLI + Chat | Fast, natural language, no hosting |
| **Storage** | Local filesystem | Free, full control, simple backup |

## Cost Breakdown

| Item | Cost |
|------|------|
| Database | $0 |
| Backend runtime | $0 (runs on user's machine/VPS) |
| Scheduling | $0 |
| LinkedIn API | $0 (within free tier) |
| Storage | $0 |
| **Total** | **$0** |

## Next Steps

1. Document user dependencies (LinkedIn OAuth setup)
2. Design system architecture
3. Begin MVP implementation
