import { PostService } from './PostService';
import { logger } from '../utils/logger';

interface ParsedCommand {
  intent: string;
  entities: Record<string, any>;
}

export class ChatService {
  private postService: PostService;

  constructor() {
    this.postService = new PostService();
  }

  async processCommand(message: string) {
    const parsed = this.parseCommand(message.toLowerCase());
    
    logger.info(`Processing command: ${parsed.intent}`, parsed.entities);

    switch (parsed.intent) {
      case 'create_draft':
        return this.handleCreateDraft(parsed.entities);
      
      case 'list_posts':
        return this.handleListPosts(parsed.entities);
      
      case 'schedule_post':
        return this.handleSchedulePost(parsed.entities);
      
      case 'publish_now':
        return this.handlePublishNow(parsed.entities);
      
      case 'delete_post':
        return this.handleDeletePost(parsed.entities);
      
      case 'help':
        return this.handleHelp();
      
      default:
        return {
          success: false,
          message: "I didn't understand that. Try: 'create a draft about...', 'schedule...', 'show my drafts', or 'help'"
        };
    }
  }

  private parseCommand(message: string): ParsedCommand {
    // Create draft
    if (message.match(/create|draft|new post/i)) {
      const contentMatch = message.match(/(?:about|for|saying)\s+(.+)/i);
      return {
        intent: 'create_draft',
        entities: { content: contentMatch?.[1] || message }
      };
    }

    // Schedule post
    if (message.match(/schedule/i)) {
      const timeMatch = message.match(/(?:for|at)\s+(.+)/i);
      const contentMatch = message.match(/(?:post about|draft about)\s+(.+?)(?:\s+for|\s+at|$)/i);
      
      return {
        intent: 'schedule_post',
        entities: {
          content: contentMatch?.[1],
          time: timeMatch?.[1],
          timeExpression: this.parseTimeExpression(timeMatch?.[1] || '')
        }
      };
    }

    // List posts
    if (message.match(/show|list|get|my posts|drafts|scheduled/i)) {
      let status = 'all';
      if (message.match(/draft/i)) status = 'draft';
      if (message.match(/scheduled/i)) status = 'scheduled';
      if (message.match(/published/i)) status = 'published';

      return {
        intent: 'list_posts',
        entities: { status }
      };
    }

    // Publish now
    if (message.match(/publish|post now/i)) {
      return {
        intent: 'publish_now',
        entities: { postId: this.extractPostId(message) }
      };
    }

    // Delete
    if (message.match(/delete|remove/i)) {
      return {
        intent: 'delete_post',
        entities: { postId: this.extractPostId(message) }
      };
    }

    // Help
    if (message.match(/help|what can you do/i)) {
      return { intent: 'help', entities: {} };
    }

    return { intent: 'unknown', entities: {} };
  }

  private parseTimeExpression(timeStr: string): Date | null {
    const now = new Date();
    
    // Tomorrow
    if (timeStr.match(/tomorrow/i)) {
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      
      // Extract time if provided
      const timeMatch = timeStr.match(/(\d+)(?::(\d+))?\s*(am|pm)?/i);
      if (timeMatch) {
        let hour = parseInt(timeMatch[1]);
        const minute = parseInt(timeMatch[2] || '0');
        const ampm = timeMatch[3]?.toLowerCase();
        
        if (ampm === 'pm' && hour !== 12) hour += 12;
        if (ampm === 'am' && hour === 12) hour = 0;
        
        tomorrow.setHours(hour, minute, 0, 0);
      } else {
        tomorrow.setHours(9, 0, 0, 0); // Default 9am
      }
      
      return tomorrow;
    }

    // Today
    if (timeStr.match(/today/i)) {
      const today = new Date(now);
      const timeMatch = timeStr.match(/(\d+)(?::(\d+))?\s*(am|pm)?/i);
      
      if (timeMatch) {
        let hour = parseInt(timeMatch[1]);
        const minute = parseInt(timeMatch[2] || '0');
        const ampm = timeMatch[3]?.toLowerCase();
        
        if (ampm === 'pm' && hour !== 12) hour += 12;
        if (ampm === 'am' && hour === 12) hour = 0;
        
        today.setHours(hour, minute, 0, 0);
        return today;
      }
    }

    return null;
  }

  private extractPostId(message: string): string | null {
    // Try to extract post ID or refer to "my latest"
    const idMatch = message.match(/(?:post|draft)\s+([a-f0-9-]{36})/i);
    return idMatch?.[1] || null;
  }

  private async handleCreateDraft(entities: any) {
    try {
      const post = await this.postService.createPost({
        content: entities.content
      });
      
      return {
        success: true,
        message: `Created draft post (ID: ${post.id})`,
        post
      };
    } catch (error) {
      return { success: false, message: 'Failed to create draft' };
    }
  }

  private async handleListPosts(entities: any) {
    try {
      const posts = await this.postService.listPosts({
        status: entities.status === 'all' ? undefined : entities.status,
        limit: 10
      });

      const statusLabel = entities.status === 'all' ? '' : `${entities.status} `;
      
      return {
        success: true,
        message: `Found ${posts.length} ${statusLabel}posts`,
        posts
      };
    } catch (error) {
      return { success: false, message: 'Failed to list posts' };
    }
  }

  private async handleSchedulePost(entities: any) {
    try {
      if (!entities.timeExpression) {
        return { success: false, message: 'Could not understand when to schedule. Try: "schedule for tomorrow 9am"' };
      }

      // Create draft first if content provided
      let postId = entities.postId;
      if (!postId && entities.content) {
        const post = await this.postService.createPost({ content: entities.content });
        postId = post.id;
      }

      if (!postId) {
        return { success: false, message: 'Please specify which post to schedule or provide content' };
      }

      const post = await this.postService.schedulePost(postId, entities.timeExpression);
      
      return {
        success: true,
        message: `Scheduled post for ${entities.timeExpression.toLocaleString()}`,
        post
      };
    } catch (error) {
      return { success: false, message: 'Failed to schedule post' };
    }
  }

  private async handlePublishNow(entities: any) {
    try {
      if (!entities.postId) {
        return { success: false, message: 'Please specify which post to publish' };
      }

      const post = await this.postService.publishNow(entities.postId);
      
      return {
        success: true,
        message: 'Post published successfully!',
        post
      };
    } catch (error) {
      return { success: false, message: 'Failed to publish post' };
    }
  }

  private async handleDeletePost(entities: any) {
    try {
      if (!entities.postId) {
        return { success: false, message: 'Please specify which post to delete' };
      }

      await this.postService.deletePost(entities.postId);
      
      return {
        success: true,
        message: 'Post deleted successfully'
      };
    } catch (error) {
      return { success: false, message: 'Failed to delete post' };
    }
  }

  private handleHelp() {
    return {
      success: true,
      message: 'Available commands:',
      commands: [
        'create a draft about [topic]',
        'schedule [post] for tomorrow 9am',
        'show my drafts',
        'show my scheduled posts',
        'publish post [id]',
        'delete post [id]'
      ]
    };
  }
}
