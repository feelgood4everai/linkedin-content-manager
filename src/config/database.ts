/**
 * Database Configuration
 *
 * Sets up SQLite database with better-sqlite3 for synchronous, fast operations.
 * Creates tables if they don't exist and handles migrations.
 *
 * Design Decision: better-sqlite3 chosen for:
 * - Synchronous API (simpler code, no async/await complexity)
 * - Better performance for read-heavy workloads
 * - Zero external dependencies (no native compilation issues)
 */

import Database from 'better-sqlite3';
import { paths } from './env';
import { log } from '../utils/logger';
import fs from 'fs';
import path from 'path';

// Ensure data directory exists
const dbDir = path.dirname(paths.database);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

// Create database connection
const db = new Database(paths.database);

// Enable WAL mode for better concurrency
// WAL = Write-Ahead Logging, allows reads during writes
db.pragma('journal_mode = WAL');

// Enable foreign keys
db.pragma('foreign_keys = ON');

log.info('Database connected', { path: paths.database });

// Initialize schema
export function initSchema(): void {
  log.info('Initializing database schema...');

  // Posts table
  db.exec(`
    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      visibility TEXT NOT NULL DEFAULT 'PUBLIC',
      scheduled_at DATETIME,
      published_at DATETIME,
      media_urls TEXT DEFAULT '[]',
      linkedin_post_id TEXT,
      linkedin_urn TEXT,
      retry_count INTEGER DEFAULT 0,
      last_error TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Indexes for posts
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_posts_status ON posts(status);
    CREATE INDEX IF NOT EXISTS idx_posts_scheduled_at ON posts(scheduled_at);
    CREATE INDEX IF NOT EXISTS idx_posts_status_scheduled ON posts(status, scheduled_at);
  `);

  // Auth tokens table
  db.exec(`
    CREATE TABLE IF NOT EXISTS auth_tokens (
      id TEXT PRIMARY KEY,
      access_token TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      expires_at DATETIME NOT NULL,
      scope TEXT NOT NULL,
      linkedin_id TEXT NOT NULL,
      linkedin_name TEXT,
      linkedin_email TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Analytics table
  db.exec(`
    CREATE TABLE IF NOT EXISTS post_analytics (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      linkedin_post_id TEXT NOT NULL,
      impressions INTEGER DEFAULT 0,
      clicks INTEGER DEFAULT 0,
      likes INTEGER DEFAULT 0,
      comments INTEGER DEFAULT 0,
      shares INTEGER DEFAULT 0,
      last_synced_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // App state table (for scheduler tracking, etc.)
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Command history table (for chat interface)
  db.exec(`
    CREATE TABLE IF NOT EXISTS command_history (
      id TEXT PRIMARY KEY,
      command TEXT NOT NULL,
      response TEXT,
      success BOOLEAN DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  log.info('Database schema initialized');
}

// Run migrations
initSchema();

export default db;
