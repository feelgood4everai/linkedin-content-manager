/**
 * Auth Token Model
 *
 * Manages OAuth tokens for LinkedIn authentication.
 * Tokens are encrypted at rest for security.
 */

import db from '../config/database';
import { v4 as uuidv4 } from 'uuid';
import { encrypt, decrypt } from '../utils/encryption';
import { log } from '../utils/logger';

export interface AuthToken {
  id: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  scope: string[];
  linkedInId: string;
  linkedInName: string | null;
  linkedInEmail: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface AuthTokenRow {
  id: string;
  access_token: string;
  refresh_token: string;
  expires_at: string;
  scope: string;
  linkedin_id: string;
  linkedin_name: string | null;
  linkedin_email: string | null;
  created_at: string;
  updated_at: string;
}

function rowToAuthToken(row: AuthTokenRow): AuthToken {
  // Decrypt tokens when reading from database
  try {
    return {
      id: row.id,
      accessToken: decrypt(row.access_token),
      refreshToken: decrypt(row.refresh_token),
      expiresAt: new Date(row.expires_at),
      scope: JSON.parse(row.scope),
      linkedInId: row.linkedin_id,
      linkedInName: row.linkedin_name,
      linkedInEmail: row.linkedin_email,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  } catch (error) {
    log.error('Failed to decrypt auth token', { tokenId: row.id, error: (error as Error).message });
    throw new Error('Failed to decrypt authentication tokens. Check your ENCRYPTION_KEY.');
  }
}

const statements = {
  create: db.prepare(`
    INSERT INTO auth_tokens (id, access_token, refresh_token, expires_at, scope, linkedin_id, linkedin_name, linkedin_email)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `),

  findLatest: db.prepare('SELECT * FROM auth_tokens ORDER BY created_at DESC LIMIT 1'),

  findById: db.prepare('SELECT * FROM auth_tokens WHERE id = ?'),

  updateTokens: db.prepare(`
    UPDATE auth_tokens SET
      access_token = ?,
      refresh_token = ?,
      expires_at = ?,
      updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `),

  deleteAll: db.prepare('DELETE FROM auth_tokens'),

  deleteById: db.prepare('DELETE FROM auth_tokens WHERE id = ?'),
};

export const AuthTokenModel = {
  /**
   * Store new OAuth tokens
   */
  create(data: {
    accessToken: string;
    refreshToken: string;
    expiresAt: Date;
    scope: string[];
    linkedInId: string;
    linkedInName?: string;
    linkedInEmail?: string;
  }): AuthToken {
    const id = uuidv4();

    // Encrypt tokens before storing
    const encryptedAccess = encrypt(data.accessToken);
    const encryptedRefresh = encrypt(data.refreshToken);

    statements.create.run(
      id,
      encryptedAccess,
      encryptedRefresh,
      data.expiresAt.toISOString(),
      JSON.stringify(data.scope),
      data.linkedInId,
      data.linkedInName || null,
      data.linkedInEmail || null
    );

    const row = statements.findById.get(id) as AuthTokenRow;
    return rowToAuthToken(row);
  },

  /**
   * Get the most recent auth token
   */
  getLatest(): AuthToken | null {
    const row = statements.findLatest.get() as AuthTokenRow | undefined;
    return row ? rowToAuthToken(row) : null;
  },

  /**
   * Check if we have valid tokens
   */
  hasValidTokens(): boolean {
    const token = this.getLatest();
    if (!token) return false;

    // Check if token is not expired (with 5 minute buffer)
    const bufferMs = 5 * 60 * 1000;
    return token.expiresAt.getTime() > Date.now() + bufferMs;
  },

  /**
   * Update tokens after refresh
   */
  updateTokens(
    id: string,
    data: {
      accessToken: string;
      refreshToken: string;
      expiresAt: Date;
    }
  ): AuthToken | null {
    const encryptedAccess = encrypt(data.accessToken);
    const encryptedRefresh = encrypt(data.refreshToken);

    statements.updateTokens.run(
      encryptedAccess,
      encryptedRefresh,
      data.expiresAt.toISOString(),
      id
    );

    return this.getLatest();
  },

  /**
   * Delete all tokens (logout)
   */
  deleteAll(): void {
    statements.deleteAll.run();
    log.info('All auth tokens deleted');
  },

  /**
   * Delete specific token
   */
  deleteById(id: string): boolean {
    const result = statements.deleteById.run(id);
    return result.changes > 0;
  },
};
