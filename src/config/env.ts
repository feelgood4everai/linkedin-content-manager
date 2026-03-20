/**
 * Environment Configuration
 * 
 * Validates and exports environment variables.
 * Uses Zod for runtime validation with helpful error messages.
 */

import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';

// Load .env file
dotenv.config();

// Define environment schema with validation
const envSchema = z.object({
  // LinkedIn OAuth
  LINKEDIN_CLIENT_ID: z.string().min(1, 'LinkedIn Client ID is required'),
  LINKEDIN_CLIENT_SECRET: z.string().min(1, 'LinkedIn Client Secret is required'),
  LINKEDIN_REDIRECT_URI: z.string().url('LinkedIn Redirect URI must be a valid URL'),
  
  // Application
  PORT: z.string().default('3000').transform(Number),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  
  // Database
  DATABASE_PATH: z.string().default('./data/content.db'),
  
  // Storage
  UPLOADS_DIR: z.string().default('./uploads'),
  MAX_FILE_SIZE: z.string().default('5242880').transform(Number),
  
  // Security
  ENCRYPTION_KEY: z.string().min(16, 'Encryption key must be at least 16 characters'),
  
  // Logging
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),
  LOG_FILE: z.string().default('./logs/app.log'),
});

// Parse and validate environment variables
const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('❌ Invalid environment variables:');
  parsedEnv.error.issues.forEach((issue) => {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  });
  console.error('\nPlease check your .env file and ensure all required variables are set.');
  console.error('Copy .env.example to .env and fill in your values.\n');
  process.exit(1);
}

// Export validated environment
export const env = parsedEnv.data;

// Helper to check if we're in development
export const isDevelopment = env.NODE_ENV === 'development';

// Helper to check if we're in production
export const isProduction = env.NODE_ENV === 'production';

// Resolve absolute paths
export const paths = {
  database: path.resolve(env.DATABASE_PATH),
  uploads: path.resolve(env.UPLOADS_DIR),
  logs: path.resolve(path.dirname(env.LOG_FILE)),
  logFile: path.resolve(env.LOG_FILE),
};
