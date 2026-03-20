# Slice 3: Architecture Design

This document defines the complete system architecture for the LinkedIn Content Manager.

---

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                     LinkedIn Content Manager                     │
├─────────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐  │
│  │   Chat CLI   │  │   Scheduler  │  │   LinkedIn API       │  │
│  │   Interface  │  │   Engine     │  │   Integration        │  │
│  └──────┬───────┘  └──────┬───────┘  └──────────┬───────────┘  │
│         │                 │                      │              │
│         └─────────────────┼──────────────────────┘              │
│                           │                                     │
│                  ┌────────▼────────┐                           │
│                  │   Core Service  │                           │
│                  │   Layer         │                           │
│                  └────────┬────────┘                           │
│                           │                                     │
│         ┌─────────────────┼─────────────────┐                  │
│         │                 │                 │                  │
│  ┌──────▼──────┐  ┌──────▼──────┐  ┌──────▼──────┐            │
│  │   SQLite    │  │   File      │  │   Auth      │            │
│  │   Database  │  │   Storage   │  │   Manager   │            │
│  └─────────────┘  └─────────────┘  └─────────────┘            │
└─────────────────────────────────────────────────────────────────┘
```

---

## Data Models

### Post Model

```typescript
interface Post {
  id: string;                    // UUID v4
  content: string;               // Post text content
  status: PostStatus;            // draft | scheduled | published | failed
  visibility: Visibility;        // PUBLIC | CONNECTIONS
  
  // Scheduling
  scheduledAt: Date | null;      // When to publish
  publishedAt: Date | null;      // When actually published
  
  // Media
  mediaUrls: string[];           // Local paths to uploaded images
  
  // LinkedIn API
  linkedInPostId: string | null; // LinkedIn's post ID after publishing
  linkedInUrn: string | null;    // LinkedIn URN for the post
  
  // Metadata
  createdAt: Date;
  updatedAt: Date;
  retryCount: number;            // Failed publish retries
  lastError: string | null;      // Error message if failed
}

enum PostStatus {
  DRAFT = 'draft',
  SCHEDULED = 'scheduled',
  PUBLISHING = 'publishing',
  PUBLISHED = 'published',
  FAILED = 'failed'
}

enum Visibility {
  PUBLIC = 'PUBLIC',
  CONNECTIONS = 'CONNECTIONS'
}
```

### Schedule Model

```typescript
interface Schedule {
  id: string;
  postId: string;                // Reference to Post
  
  // Cron-like scheduling (optional, for recurring)
  cronExpression: string | null; // e.g., "0 9 * * 1" (Mondays at 9am)
  
  // One-time scheduling
  scheduledTime: Date;
  timezone: string;              // User's timezone, e.g., "America/New_York"
  
  // Status
  isActive: boolean;
  executedAt: Date | null;
  
  createdAt: Date;
}
```

### Auth Token Model

```typescript
interface AuthToken {
  id: string;
  
  // OAuth tokens (encrypted at rest)
  accessToken: string;
  refreshToken: string;
  
  // Token metadata
  expiresAt: Date;               // Access token expiry
  scope: string[];               // Granted scopes
  
  // LinkedIn user info
  linkedInId: string;
  linkedInName: string;
  linkedInEmail: string;
  
  // Tracking
  createdAt: Date;
  updatedAt: Date;
}
```

### Analytics Model (Basic)

```typescript
interface PostAnalytics {
  id: string;
  postId: string;
  linkedInPostId: string;
  
  // Metrics (updated periodically)
  impressions: number;
  clicks: number;
  likes: number;
  comments: number;
  shares: number;
  
  // Tracking
  lastSyncedAt: Date;
  createdAt: Date;
}
```

---

## Database Schema (SQLite)

```sql
-- Posts table
CREATE TABLE posts (
    id TEXT PRIMARY KEY,
    content TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    visibility TEXT NOT NULL DEFAULT 'PUBLIC',
    scheduled_at DATETIME,
    published_at DATETIME,
    media_urls TEXT DEFAULT '[]',  -- JSON array
    linkedin_post_id TEXT,
    linkedin_urn TEXT,
    retry_count INTEGER DEFAULT 0,
    last_error TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for common queries
CREATE INDEX idx_posts_status ON posts(status);
CREATE INDEX idx_posts_scheduled_at ON posts(scheduled_at);
CREATE INDEX idx_posts_status_scheduled ON posts(status, scheduled_at);

-- Auth tokens table
CREATE TABLE auth_tokens (
    id TEXT PRIMARY KEY,
    access_token TEXT NOT NULL,
    refresh_token TEXT NOT NULL,
    expires_at DATETIME NOT NULL,
    scope TEXT NOT NULL,  -- JSON array
    linkedin_id TEXT NOT NULL,
    linkedin_name TEXT,
    linkedin_email TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Analytics table
CREATE TABLE post_analytics (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL REFERENCES posts(id),
    linkedin_post_id TEXT NOT NULL,
    impressions INTEGER DEFAULT 0,
    clicks INTEGER DEFAULT 0,
    likes INTEGER DEFAULT 0,
    comments INTEGER DEFAULT 0,
    shares INTEGER DEFAULT 0,
    last_synced_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Application state table (for scheduler tracking)
CREATE TABLE app_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

---

## API Endpoints

### Authentication Routes

```
GET  /auth/linkedin              → Redirect to LinkedIn OAuth
GET  /auth/linkedin/callback     → OAuth callback, store tokens
POST /auth/refresh               → Manually refresh access token
POST /auth/logout                → Clear tokens (revoke optional)
GET  /auth/status                → Check authentication status
```

### Post Management Routes

```
GET    /api/posts                → List all posts (with filters)
GET    /api/posts/:id            → Get single post
POST   /api/posts                → Create new post (draft)
PUT    /api/posts/:id            → Update post content
DELETE /api/posts/:id            → Delete post

POST   /api/posts/:id/schedule   → Schedule a post
POST   /api/posts/:id/publish    → Publish immediately
POST   /api/posts/:id/unschedule → Cancel scheduled post
POST   /api/posts/:id/draft      → Move back to drafts
```

### Media Routes

```
POST   /api/media/upload         → Upload image(s) for post
DELETE /api/media/:id            → Delete uploaded image
GET    /api/media/:id            → Serve image (for preview)
```

### Analytics Routes

```
GET    /api/analytics            → Get overall analytics
GET    /api/analytics/:postId    → Get analytics for specific post
POST   /api/analytics/sync       → Trigger manual sync with LinkedIn
```

### Chat/Command Routes

```
POST   /api/chat/command         → Process natural language command
GET    /api/chat/history         → Get command history
```

---

## Scheduling Engine Design

### Architecture

```
┌─────────────────────────────────────────┐
│           Scheduling Engine             │
├─────────────────────────────────────────┤
│  ┌─────────────┐    ┌───────────────┐  │
│  │  Cron Job   │───→│  Job Queue    │  │
│  │  (1 min)    │    │  (in-memory)  │  │
│  └─────────────┘    └───────┬───────┘  │
│                             │          │
│                      ┌──────▼───────┐  │
│                      │  Job Worker  │  │
│                      │  (async)     │  │
│                      └──────┬───────┘  │
│                             │          │
│                      ┌──────▼───────┐  │
│                      │  Publisher   │  │
│                      │  (LinkedIn)  │  │
│                      └──────────────┘  │
└─────────────────────────────────────────┘
```

### Cron Job Logic

```typescript
// Runs every minute
cron.schedule('* * * * *', async () => {
  const now = new Date();
  
  // Find posts ready to publish
  const posts = await db.query(`
    SELECT * FROM posts 
    WHERE status = 'scheduled' 
    AND scheduled_at <= ?
    ORDER BY scheduled_at ASC
  `, [now]);
  
  for (const post of posts) {
    // Mark as publishing (prevents duplicate runs)
    await updatePostStatus(post.id, 'publishing');
    
    // Add to job queue
    jobQueue.add(() => publishPost(post));
  }
});
```

### Publishing Flow

```
1. Validate post (content not empty, tokens valid)
2. Refresh access token if needed
3. Upload media to LinkedIn (if any)
4. Create post via LinkedIn API
5. Update post status to 'published'
6. Store LinkedIn post ID
7. If failed: increment retry count, schedule retry (exponential backoff)
```

### Retry Logic

```typescript
const MAX_RETRIES = 3;
const RETRY_DELAYS = [5, 15, 60]; // minutes

async function publishPost(post: Post): Promise<void> {
  try {
    // Attempt publish
    const result = await linkedInApi.createPost(post);
    
    // Success
    await updatePost(post.id, {
      status: 'published',
      linkedInPostId: result.id,
      publishedAt: new Date()
    });
    
  } catch (error) {
    const retryCount = post.retryCount + 1;
    
    if (retryCount >= MAX_RETRIES) {
      // Max retries reached
      await updatePost(post.id, {
        status: 'failed',
        retryCount,
        lastError: error.message
      });
    } else {
      // Schedule retry
      const delayMinutes = RETRY_DELAYS[retryCount - 1];
      const nextAttempt = addMinutes(new Date(), delayMinutes);
      
      await updatePost(post.id, {
        retryCount,
        scheduledAt: nextAttempt,
        lastError: error.message
      });
    }
  }
}
```

---

## LinkedIn Integration Flow

### OAuth Authentication Flow

```
┌─────────┐                                    ┌──────────┐
│  User   │──→ GET /auth/linkedin              │   App    │
│         │                                    │          │
│         │←── Redirect to LinkedIn OAuth ─────┤          │
│         │                                    │          │
│         │──→ Authorize on LinkedIn           │          │
│         │                                    │          │
│         │←── Redirect to /auth/linkedin/     │          │
│         │              callback?code=xxx      │          │
│         │                                    │          │
│         │──→ App exchanges code for tokens   │          │
│         │                                    │          │
│         │←── Store tokens, show success ─────┤          │
└─────────┘                                    └──────────┘
```

### Post Publishing Flow

```
1. POST /api/posts/:id/publish
   ↓
2. Validate access token (refresh if needed)
   ↓
3. If media exists:
   a. Register upload with LinkedIn
   b. Upload image to provided URL
   c. Get media URN
   ↓
4. Create post payload:
   {
     "author": "urn:li:person:{id}",
     "lifecycleState": "PUBLISHED",
     "specificContent": {
       "com.linkedin.ugc.ShareContent": {
         "shareCommentary": { "text": "..." },
         "shareMediaCategory": "IMAGE", // or NONE
         "media": [...] // if images
       }
     },
     "visibility": { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" }
   }
   ↓
5. POST to /v2/ugcPosts
   ↓
6. Store LinkedIn post ID/URN
   ↓
7. Return success
```

---

## Chat Command Interface

### Command Parser Architecture

```
Natural Language Input
         ↓
┌─────────────────┐
│ Intent Classifier│  → Identifies command type
└────────┬────────┘
         ↓
┌─────────────────┐
│ Entity Extractor │  → Pulls dates, times, content
└────────┬────────┘
         ↓
┌─────────────────┐
│ Command Executor │  → Calls appropriate service
└─────────────────┘
```

### Supported Commands

| Intent | Example Input | Action |
|--------|---------------|--------|
| `create_draft` | "Create a draft about AI trends" | Create new draft post |
| `schedule_post` | "Schedule my draft about AI for tomorrow 9am" | Schedule existing draft |
| `list_posts` | "Show my scheduled posts" | List posts with filter |
| `publish_now` | "Publish my AI draft now" | Immediate publish |
| `delete_post` | "Delete the AI draft" | Remove post |
| `get_analytics` | "How did my last post perform?" | Show analytics |
| `help` | "What can you do?" | Show command help |

### Command Examples

```typescript
// Example: "Schedule a post about AI for tomorrow at 9am"
const parsed = {
  intent: 'schedule_post',
  entities: {
    content: 'AI trends are transforming how we work...',
    scheduledAt: '2024-03-21T09:00:00',
    visibility: 'PUBLIC'
  }
};

// Example: "Show my drafts"
const parsed = {
  intent: 'list_posts',
  entities: {
    status: 'draft'
  }
};
```

---

## Directory Structure

```
linkedin-content-manager/
├── src/
│   ├── config/
│   │   ├── database.ts          # SQLite connection
│   │   ├── env.ts               # Environment validation
│   │   └── constants.ts         # App constants
│   ├── models/
│   │   ├── Post.ts              # Post data access
│   │   ├── AuthToken.ts         # Token data access
│   │   └── Analytics.ts         # Analytics data access
│   ├── services/
│   │   ├── LinkedInService.ts   # LinkedIn API wrapper
│   │   ├── SchedulerService.ts  # Cron and job management
│   │   ├── PostService.ts       # Post business logic
│   │   └── ChatService.ts       # Command parsing
│   ├── routes/
│   │   ├── auth.ts              # Auth endpoints
│   │   ├── posts.ts             # Post endpoints
│   │   ├── media.ts             # Media endpoints
│   │   ├── analytics.ts         # Analytics endpoints
│   │   └── chat.ts              # Chat endpoints
│   ├── middleware/
│   │   ├── auth.ts              # Token validation
│   │   ├── errorHandler.ts      # Global error handling
│   │   └── validation.ts        # Request validation
│   ├── utils/
│   │   ├── encryption.ts        # Token encryption
│   │   ├── dateHelpers.ts       # Date/time utilities
│   │   └── logger.ts            # Logging utility
│   └── index.ts                 # App entry point
├── data/                        # SQLite database (gitignored)
├── uploads/                     # Media uploads (gitignored)
├── logs/                        # Application logs (gitignored)
├── docs/                        # Documentation
├── tests/                       # Test files
├── .env.example                 # Environment template
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

---

## Technology Stack Summary

| Layer | Technology | Purpose |
|-------|------------|---------|
| Runtime | Node.js 18+ | JavaScript runtime |
| Language | TypeScript | Type safety |
| Framework | Express.js | Web server |
| Database | SQLite + better-sqlite3 | Data persistence |
| Scheduling | node-cron | Cron jobs |
| HTTP Client | axios | API requests |
| Auth | Passport.js | OAuth handling |
| Validation | zod | Schema validation |
| Logging | winston | Application logging |

---

## Security Considerations

1. **Token Encryption**: OAuth tokens encrypted at rest using AES-256
2. **HTTPS Required**: All LinkedIn API calls over HTTPS
3. **Input Validation**: All inputs validated with Zod schemas
4. **Rate Limiting**: Built-in rate limiting on API endpoints
5. **CORS**: Restricted to localhost in development
6. **File Uploads**: Limited file types (jpg, png, gif), max size 5MB

---

## Error Handling Strategy

```typescript
// Custom error classes
class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public statusCode: number = 500
  ) {
    super(message);
  }
}

class LinkedInAPIError extends AppError {
  constructor(message: string, public linkedInCode?: string) {
    super('LINKEDIN_API_ERROR', message, 502);
  }
}

class ValidationError extends AppError {
  constructor(message: string) {
    super('VALIDATION_ERROR', message, 400);
  }
}

class AuthError extends AppError {
  constructor(message: string) {
    super('AUTH_ERROR', message, 401);
  }
}
```

All errors bubble up to global error handler middleware for consistent response format.
