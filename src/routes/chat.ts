import { Router } from 'express';
import { ChatService } from '../services/ChatService';
import { authenticateToken } from '../middleware/auth';

const router = Router();
const chatService = new ChatService();

// Process natural language command
router.post('/command', authenticateToken, async (req, res, next) => {
  try {
    const { message } = req.body;
    
    if (!message) {
      return res.status(400).json({ error: 'Message is required' });
    }

    const result = await chatService.processCommand(message);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

export default router;
