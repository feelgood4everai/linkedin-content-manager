import { Request, Response, NextFunction } from 'express';
import { db } from '../config/database';
import { decrypt } from '../utils/encryption';
import { logger } from '../utils/logger';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    name: string;
    accessToken: string;
  };
}

export const authenticateToken = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    // Get token from database
    const tokenData = db.prepare('SELECT * FROM auth_tokens WHERE id = ?').get('primary');

    if (!tokenData) {
      return res.status(401).json({ 
        error: 'Not authenticated',
        message: 'Please authenticate at /auth/linkedin'
      });
    }

    // Check if token is expired
    const expiresAt = new Date(tokenData.expires_at);
    if (expiresAt < new Date()) {
      return res.status(401).json({
        error: 'Token expired',
        message: 'Please re-authenticate at /auth/linkedin'
      });
    }

    // Attach user to request
    req.user = {
      id: tokenData.linkedin_id,
      name: tokenData.linkedin_name,
      accessToken: decrypt(tokenData.access_token)
    };

    next();
  } catch (error) {
    logger.error('Auth middleware error:', error);
    return res.status(500).json({ error: 'Authentication error' });
  }
};
