import cron from 'node-cron';
import { PostService } from './PostService';
import { LinkedInService } from './LinkedInService';
import { db } from '../config/database';
import { logger } from '../utils/logger';

export class SchedulerService {
  private postService: PostService;
  private linkedInService: LinkedInService;
  private isRunning: boolean = false;

  constructor() {
    this.postService = new PostService();
    this.linkedInService = new LinkedInService();
  }

  start() {
    if (this.isRunning) {
      logger.warn('Scheduler is already running');
      return;
    }

    logger.info('Starting LinkedIn Content Scheduler...');

    // Run every minute
    cron.schedule('* * * * *', async () => {
      await this.checkAndPublishScheduledPosts();
    });

    this.isRunning = true;
    logger.info('Scheduler started - checking for posts every minute');
  }

  stop() {
    this.isRunning = false;
    logger.info('Scheduler stopped');
  }

  private async checkAndPublishScheduledPosts() {
    try {
      const postsToPublish = await this.postService.getPostsToPublish();

      if (postsToPublish.length > 0) {
        logger.info(`Found ${postsToPublish.length} posts to publish`);
      }

      for (const post of postsToPublish) {
        await this.publishPost(post);
      }
    } catch (error) {
      logger.error('Error checking scheduled posts:', error);
    }
  }

  private async publishPost(post: any) {
    try {
      logger.info(`Publishing post: ${post.id}`);

      // Mark as publishing
      db.prepare("UPDATE posts SET status = 'publishing' WHERE id = ?").run(post.id);

      // Publish to LinkedIn
      const result = await this.linkedInService.publishPost(post);

      // Update as published
      db.prepare(`
        UPDATE posts 
        SET status = 'published',
            published_at = CURRENT_TIMESTAMP,
            linkedin_post_id = ?,
            retry_count = 0,
            last_error = NULL
        WHERE id = ?
      `).run(result.postId, post.id);

      logger.info(`Successfully published post: ${post.id} to LinkedIn: ${result.postId}`);

    } catch (error: any) {
      logger.error(`Failed to publish post ${post.id}:`, error);

      const retryCount = (post.retry_count || 0) + 1;
      const maxRetries = 3;

      if (retryCount >= maxRetries) {
        // Max retries reached - mark as failed
        db.prepare(`
          UPDATE posts 
          SET status = 'failed',
              retry_count = ?,
              last_error = ?
          WHERE id = ?
        `).run(retryCount, error.message, post.id);

        logger.error(`Post ${post.id} failed after ${maxRetries} retries`);
      } else {
        // Schedule retry with exponential backoff
        const delays = [5, 15, 60]; // minutes
        const delayMinutes = delays[retryCount - 1] || 60;
        const nextAttempt = new Date(Date.now() + delayMinutes * 60 * 1000);

        db.prepare(`
          UPDATE posts 
          SET status = 'scheduled',
              scheduled_at = ?,
              retry_count = ?,
              last_error = ?
          WHERE id = ?
        `).run(nextAttempt.toISOString(), retryCount, error.message, post.id);

        logger.info(`Scheduled retry for post ${post.id} at ${nextAttempt.toISOString()}`);
      }
    }
  }

  // Run once (for manual/script execution)
  async runOnce() {
    logger.info('Running scheduler once...');
    await this.checkAndPublishScheduledPosts();
  }
}

// Export singleton
export const scheduler = new SchedulerService();
