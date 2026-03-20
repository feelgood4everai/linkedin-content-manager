/**
 * Post Model
 *
 * Data access layer for posts. Provides CRUD operations and query methods.
 * Uses better-sqlite3 prepared statements for performance and security.
 */

import db from '../config/database';
import { v4 as uuidv4 } from 'uuid';

// Enums
export enum PostStatus {
  DRAFT = 'draft',
  SCHEDULED = 'scheduled',
  PUBLISHING = 'publishing',
  PUBLISHED = 'published',
  FAILED = 'failed',
}

export enum Visibility {
  PUBLIC = 'PUBLIC',
  CONNECTIONS = 'CONNECTIONS',
}

// TypeScript interface
export interface Post {
  id: string;
  content: string;
  status: PostStatus;
  visibility: Visibility;
  scheduledAt: Date | null;
  publishedAt: Date | null;
  mediaUrls: string[];
  linkedInPostId: string | null;
  linkedInUrn: string | null;
  retryCount: number;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// Database row type (snake_case from SQLite)
interface PostRow {
  id: string;
  content: string;
  status: string;
  visibility: string;
  scheduled_at: string | null;
  published_at: string | null;
  media_urls: string;
  linkedin_post_id: string | null;
  linkedin_urn: string | null;
  retry_count: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

// Helper to convert DB row to Post object
function rowToPost(row: PostRow): Post {
  return {
    id: row.id,
    content: row.content,
    status: row.status as PostStatus,
    visibility: row.visibility as Visibility,
    scheduledAt: row.scheduled_at ? new Date(row.scheduled_at) : null,
    publishedAt: row.published_at ? new Date(row.published_at) : null,
    mediaUrls: JSON.parse(row.media_urls || '[]'),
    linkedInPostId: row.linkedin_post_id,
    linkedInUrn: row.linkedin_urn,
    retryCount: row.retry_count,
    lastError: row.last_error,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

// Prepared statements (performance optimization)
const statements = {
  create: db.prepare(`
    INSERT INTO posts (id, content, status, visibility, scheduled_at, media_urls)
    VALUES (?, ?, ?, ?, ?, ?)
  `),

  findById: db.prepare('SELECT * FROM posts WHERE id = ?'),

  findAll: db.prepare('SELECT * FROM posts ORDER BY created_at DESC'),

  findByStatus: db.prepare('SELECT * FROM posts WHERE status = ? ORDER BY created_at DESC'),

  findScheduledBefore: db.prepare(`
    SELECT * FROM posts 
    WHERE status = 'scheduled' 
    AND scheduled_at <= ?
    ORDER BY scheduled_at ASC
  `),

  update: db.prepare(`
    UPDATE posts SET
      content = COALESCE(?, content),
      status = COALESCE(?, status),
      visibility = COALESCE(?, visibility),
      scheduled_at = COALESCE(?, scheduled_at),
      published_at = COALESCE(?, published_at),
      media_urls = COALESCE(?, media_urls),
      linkedin_post_id = COALESCE(?, linkedin_post_id),
      linkedin_urn = COALESCE(?, linkedin_urn),
      retry_count = COALESCE(?, retry_count),
      last_error = COALESCE(?, last_error),
      updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `),

  delete: db.prepare('DELETE FROM posts WHERE id = ?'),

  countByStatus: db.prepare('SELECT COUNT(*) as count FROM posts WHERE status = ?'),
};

export const PostModel = {
  /**
   * Create a new post
   */
  create(data: {
    content: string;
    status?: PostStatus;
    visibility?: Visibility;
    scheduledAt?: Date | null;
    mediaUrls?: string[];
  }): Post {
    const id = uuidv4();
    const status = data.status || PostStatus.DRAFT;
    const visibility = data.visibility || Visibility.PUBLIC;
    const scheduledAt = data.scheduledAt || null;
    const mediaUrls = JSON.stringify(data.mediaUrls || []);

    statements.create.run(id, data.content, status, visibility, scheduledAt, mediaUrls);

    const row = statements.findById.get(id) as PostRow;
    return rowToPost(row);
  },

  /**
   * Find post by ID
   */
  findById(id: string): Post | null {
    const row = statements.findById.get(id) as PostRow | undefined;
    return row ? rowToPost(row) : null;
  },

  /**
   * Find all posts
   */
  findAll(): Post[] {
    const rows = statements.findAll.all() as PostRow[];
    return rows.map(rowToPost);
  },

  /**
   * Find posts by status
   */
  findByStatus(status: PostStatus): Post[] {
    const rows = statements.findByStatus.all(status) as PostRow[];
    return rows.map(rowToPost);
  },

  /**
   * Find scheduled posts that are due for publishing
   */
  findDueForPublishing(before: Date = new Date()): Post[] {
    const rows = statements.findScheduledBefore.all(before.toISOString()) as PostRow[];
    return rows.map(rowToPost);
  },

  /**
   * Update a post
   */
  update(
    id: string,
    data: Partial<
      Omit<Post, 'id' | 'createdAt' | 'updatedAt'> & {
        mediaUrls?: string[];
      }
    >
  ): Post | null {
    const current = this.findById(id);
    if (!current) return null;

    statements.update.run(
      data.content ?? null,
      data.status ?? null,
      data.visibility ?? null,
      data.scheduledAt ?? null,
      data.publishedAt ?? null,
      data.mediaUrls ? JSON.stringify(data.mediaUrls) : null,
      data.linkedInPostId ?? null,
      data.linkedInUrn ?? null,
      data.retryCount ?? null,
      data.lastError ?? null,
      id
    );

    return this.findById(id);
  },

  /**
   * Delete a post
   */
  delete(id: string): boolean {
    const result = statements.delete.run(id);
    return result.changes > 0;
  },

  /**
   * Schedule a post
   */
  schedule(id: string, scheduledAt: Date): Post | null {
    return this.update(id, {
      status: PostStatus.SCHEDULED,
      scheduledAt,
    });
  },

  /**
   * Mark post as publishing (in progress)
   */
  markPublishing(id: string): Post | null {
    return this.update(id, {
      status: PostStatus.PUBLISHING,
    });
  },

  /**
   * Mark post as published
   */
  markPublished(id: string, linkedInPostId: string, linkedInUrn: string): Post | null {
    return this.update(id, {
      status: PostStatus.PUBLISHED,
      linkedInPostId,
      linkedInUrn,
      publishedAt: new Date(),
      retryCount: 0,
      lastError: null,
    });
  },

  /**
   * Mark post as failed with retry
   */
  markFailed(id: string, error: string, incrementRetry: boolean = true): Post | null {
    const post = this.findById(id);
    if (!post) return null;

    return this.update(id, {
      status: PostStatus.FAILED,
      lastError: error,
      retryCount: incrementRetry ? post.retryCount + 1 : post.retryCount,
    });
  },

  /**
   * Move post back to drafts
   */
  unschedule(id: string): Post | null {
    return this.update(id, {
      status: PostStatus.DRAFT,
      scheduledAt: null,
    });
  },

  /**
   * Get count by status
   */
  countByStatus(status: PostStatus): number {
    const result = statements.countByStatus.get(status) as { count: number };
    return result.count;
  },
};
