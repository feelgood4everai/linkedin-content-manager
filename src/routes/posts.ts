import { Router } from 'express';
import { PostService } from '../services/PostService';
import { authenticateToken } from '../middleware/auth';

const router = Router();
const postService = new PostService();

// List posts
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const { status, limit = '20', offset = '0' } = req.query;
    const posts = await postService.listPosts({
      status: status as string,
      limit: parseInt(limit as string),
      offset: parseInt(offset as string)
    });
    res.json({ posts });
  } catch (error) {
    next(error);
  }
});

// Get single post
router.get('/:id', authenticateToken, async (req, res, next) => {
  try {
    const post = await postService.getPost(req.params.id);
    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }
    res.json({ post });
  } catch (error) {
    next(error);
  }
});

// Create post
router.post('/', authenticateToken, async (req, res, next) => {
  try {
    const { content, visibility = 'PUBLIC' } = req.body;
    const post = await postService.createPost({ content, visibility });
    res.status(201).json({ post });
  } catch (error) {
    next(error);
  }
});

// Update post
router.put('/:id', authenticateToken, async (req, res, next) => {
  try {
    const { content, visibility } = req.body;
    const post = await postService.updatePost(req.params.id, { content, visibility });
    res.json({ post });
  } catch (error) {
    next(error);
  }
});

// Delete post
router.delete('/:id', authenticateToken, async (req, res, next) => {
  try {
    await postService.deletePost(req.params.id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

// Schedule post
router.post('/:id/schedule', authenticateToken, async (req, res, next) => {
  try {
    const { scheduledAt } = req.body;
    const post = await postService.schedulePost(req.params.id, new Date(scheduledAt));
    res.json({ post });
  } catch (error) {
    next(error);
  }
});

// Publish now
router.post('/:id/publish', authenticateToken, async (req, res, next) => {
  try {
    const post = await postService.publishNow(req.params.id);
    res.json({ post });
  } catch (error) {
    next(error);
  }
});

// Unschedule
router.post('/:id/unschedule', authenticateToken, async (req, res, next) => {
  try {
    const post = await postService.unschedulePost(req.params.id);
    res.json({ post });
  } catch (error) {
    next(error);
  }
});

export default router;
