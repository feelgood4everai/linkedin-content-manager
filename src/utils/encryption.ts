/**
 * Encryption Utility
 * 
 * Provides AES-256-GCM encryption for sensitive data like OAuth tokens.
 * Uses ENCRYPTION_KEY from environment variables.
 * 
 * Design Decision: AES-256-GCM provides authenticated encryption,
 * ensuring both confidentiality and integrity of stored tokens.
 */

import crypto from 'crypto';
import { env } from '../config/env';
import { log } from './logger';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;

// Derive a 32-byte key from the provided encryption key
function getKey(): Buffer {
  // Use SHA-256 to derive a fixed-length key from the env variable
  return crypto.createHash('sha256').update(env.ENCRYPTION_KEY).digest();
}

/**
 * Encrypt a string value
 * @param text - Plain text to encrypt
 * @returns Encrypted string (base64 encoded with IV and auth tag)
 */
export function encrypt(text: string): string {
  try {
    const iv = crypto.randomBytes(IV_LENGTH);
    const key = getKey();
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const authTag = cipher.getAuthTag();
    
    // Combine IV, auth tag, and encrypted data
    const result = Buffer.concat([
      iv,
      authTag,
      Buffer.from(encrypted, 'hex'),
    ]).toString('base64');
    
    return result;
  } catch (error) {
    log.error('Encryption failed', { error: (error as Error).message });
    throw new Error('Failed to encrypt data');
  }
}

/**
 * Decrypt an encrypted string
 * @param encryptedData - Encrypted string (from encrypt function)
 * @returns Decrypted plain text
 */
export function decrypt(encryptedData: string): string {
  try {
    const data = Buffer.from(encryptedData, 'base64');
    
    // Extract IV, auth tag, and encrypted content
    const iv = data.subarray(0, IV_LENGTH);
    const authTag = data.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
    const encrypted = data.subarray(IV_LENGTH + AUTH_TAG_LENGTH);
    
    const key = getKey();
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    
    let decrypted = decipher.update(encrypted.toString('hex'), 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
  } catch (error) {
    log.error('Decryption failed', { error: (error as Error).message });
    throw new Error('Failed to decrypt data - key may be invalid');
  }
}

/**
 * Hash a value (one-way, for non-recoverable data)
 * @param value - Value to hash
 * @returns SHA-256 hash
 */
export function hash(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/**
 * Generate a cryptographically secure random token
 * @param length - Length in bytes (default: 32)
 * @returns Hex-encoded random string
 */
export function generateToken(length: number = 32): string {
  return crypto.randomBytes(length).toString('hex');
}
