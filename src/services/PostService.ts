import { db } from '../config/database';
import { LinkedInService } from './LinkedInService';
import { logger } from '../utils/logger';

export interface CreatePostInput {
  content: string;
  visibility?: string;
}

export interface UpdatePostInput {
  content?: string;
  visibility?: string;
}

export interface ListPostsFilter {
  status?: string;
  limit?: number;
  offset?: number;
}

export class PostService {
  private linkedInService: LinkedInService;

  constructor() {
    this.linkedInService = new LinkedInService();
  }

  async createPost(input: CreatePostInput) {
    const id = crypto.randomUUID();
    const stmt = db.prepare(`
      INSERT INTO posts (id, content, status, visibility, created_at, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `);

    stmt.run(id, input.content, 'draft', input.visibility || 'PUBLIC');

    return this.getPost(id);
  }

  async getPost(id: string) {
    const stmt = db.prepare('SELECT * FROM posts WHERE id = ?');
    return stmt.get(id);
  }

  async listPosts(filter: ListPostsFilter = {}) {
    const { status, limit = 20, offset = 0 } = filter;
    
    let query = 'SELECT * FROM posts';
    const params: any[] = [];

    if (status) {
      query += ' WHERE status = ?';
      params.push(status);
    }

    query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const stmt = db.prepare(query);
    return stmt.all(...params);
  }

  async updatePost(id: string, input: UpdatePostInput) {
    const post = await this.getPost(id);
    if (!post) throw new Error('Post not found');
    if (post.status === 'published') throw new Error('Cannot edit published post');

    const stmt = db.prepare(`
      UPDATE posts 
      SET content = COALESCE(?, content),
          visibility = COALESCE(?, visibility),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    stmt.run(input.content, input.visibility, id);
    return this.getPost(id);
  }

  async deletePost(id: string) {
    const post = await this.getPost(id);
    if (!post) throw new Error('Post not found');
    if (post.status === 'published') throw new Error('Cannot delete published post');

    const stmt = db.prepare('DELETE FROM posts WHERE id = ?');
    stmt.run(id);
  }

  async schedulePost(id: string, scheduledAt: Date) {
    const post = await this.getPost(id);
    if (!post) throw new Error('Post not found');
    if (post.status === 'published') throw new Error('Post already published');

    const stmt = db.prepare(`
      UPDATE posts 
      SET status = 'scheduled',
          scheduled_at = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    stmt.run(scheduledAt.toISOString(), id);
    return this.getPost(id);
  }

  async unschedulePost(id: string) {
    const post = await this.getPost(id);
    if (!post) throw new Error('Post not found');
    if (post.status !== 'scheduled') throw new Error('Post is not scheduled');

    const stmt = db.prepare(`
      UPDATE posts 
      SET status = 'draft',
          scheduled_at = NULL,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    stmt.run(id);
    return this.getPost(id);
  }

  async publishNow(id: string) {
    const post = await this.getPost(id);
    if (!post) throw new Error('Post not found');
    if (post.status === 'published') throw new Error('Post already published');

    // Publish to LinkedIn
    const result = await this.linkedInService.publishPost(post);

    // Update post status
    const stmt = db.prepare(`
      UPDATE posts 
      SET status = 'published',
          published_at = CURRENT_TIMESTAMP,
          linkedin_post_id = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    stmt.run(result.postId, id);
    return this.getPost(id);
  }

  async getPostsToPublish() {
    const stmt = db.prepare(`
      SELECT * FROM posts 
      WHERE status = 'scheduled' 
      AND scheduled_at <= ?
      ORDER BY scheduled_at ASC
    `);
    return stmt.all(new Date().toISOString());
  }
}
