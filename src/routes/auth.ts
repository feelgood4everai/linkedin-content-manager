import { Router } from 'express';
import axios from 'axios';
import { db } from '../config/database';
import { logger } from '../utils/logger';
import { encrypt, decrypt } from '../utils/encryption';

const router = Router();

const LINKEDIN_AUTH_URL = 'https://www.linkedin.com/oauth/v2/authorization';
const LINKEDIN_TOKEN_URL = 'https://www.linkedin.com/oauth/v2/accessToken';
const LINKEDIN_PROFILE_URL = 'https://api.linkedin.com/v2/me';

const CLIENT_ID = process.env.LINKEDIN_CLIENT_ID;
const CLIENT_SECRET = process.env.LINKEDIN_CLIENT_SECRET;
const REDIRECT_URI = process.env.LINKEDIN_REDIRECT_URI || 'http://localhost:3000/auth/linkedin/callback';

// Start OAuth flow
router.get('/linkedin', (req, res) => {
  const state = Buffer.from(Math.random().toString()).toString('base64');
  
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID!,
    redirect_uri: REDIRECT_URI,
    state: state,
    scope: 'r_basicprofile w_member_social'
  });

  const authUrl = `${LINKEDIN_AUTH_URL}?${params.toString()}`;
  logger.info(`Redirecting to LinkedIn OAuth: ${authUrl}`);
  res.redirect(authUrl);
});

// OAuth callback
router.get('/linkedin/callback', async (req, res, next) => {
  try {
    const { code, error, error_description } = req.query;

    if (error) {
      logger.error(`LinkedIn OAuth error: ${error} - ${error_description}`);
      return res.status(400).json({ error: 'OAuth failed', details: error_description });
    }

    if (!code) {
      return res.status(400).json({ error: 'No authorization code received' });
    }

    // Exchange code for tokens
    const tokenResponse = await axios.post(
      LINKEDIN_TOKEN_URL,
      new URLSearchParams({
        grant_type: 'authorization_code',
        code: code as string,
        redirect_uri: REDIRECT_URI,
        client_id: CLIENT_ID!,
        client_secret: CLIENT_SECRET!
      }),
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      }
    );

    const { access_token, refresh_token, expires_in } = tokenResponse.data;

    // Get user profile
    const profileResponse = await axios.get(LINKEDIN_PROFILE_URL, {
      headers: { Authorization: `Bearer ${access_token}` }
    });

    const profile = profileResponse.data;

    // Calculate expiry
    const expiresAt = new Date(Date.now() + expires_in * 1000);

    // Store tokens (encrypted)
    const stmt = db.prepare(`
      INSERT INTO auth_tokens (id, access_token, refresh_token, expires_at, scope, linkedin_id, linkedin_name)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        access_token = excluded.access_token,
        refresh_token = excluded.refresh_token,
        expires_at = excluded.expires_at,
        updated_at = CURRENT_TIMESTAMP
    `);

    stmt.run(
      'primary',
      encrypt(access_token),
      encrypt(refresh_token),
      expiresAt.toISOString(),
      JSON.stringify(['r_basicprofile', 'w_member_social']),
      profile.id,
      `${profile.localizedFirstName} ${profile.localizedLastName}`
    );

    logger.info(`LinkedIn authentication successful for user: ${profile.id}`);
    
    res.json({
      success: true,
      message: 'Authentication successful',
      user: {
        id: profile.id,
        name: `${profile.localizedFirstName} ${profile.localizedLastName}`
      }
    });

  } catch (error) {
    logger.error('LinkedIn callback error:', error);
    next(error);
  }
});

// Check auth status
router.get('/status', (req, res) => {
  try {
    const token = db.prepare('SELECT * FROM auth_tokens WHERE id = ?').get('primary');
    
    if (!token) {
      return res.json({ authenticated: false });
    }

    const isExpired = new Date(token.expires_at) < new Date();
    
    res.json({
      authenticated: true,
      user: {
        id: token.linkedin_id,
        name: token.linkedin_name
      },
      expiresAt: token.expires_at,
      needsRefresh: isExpired
    });
  } catch (error) {
    res.json({ authenticated: false, error: 'Failed to check status' });
  }
});

export default router;
