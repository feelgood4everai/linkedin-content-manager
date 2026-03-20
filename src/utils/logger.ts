/**
 * Logging Utility
 * 
 * Uses Winston for structured logging to both console and file.
 * In development: colorful console output
 * In production: JSON format for log aggregation
 */

import winston from 'winston';
import { env, paths, isDevelopment } from '../config/env';
import fs from 'fs';
import path from 'path';

// Ensure log directory exists
if (!fs.existsSync(paths.logs)) {
  fs.mkdirSync(paths.logs, { recursive: true });
}

// Define log format
const consoleFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.colorize(),
  winston.format.printf(({ level, message, timestamp, ...metadata }) => {
    let msg = `${timestamp} [${level}]: ${message}`;
    if (Object.keys(metadata).length > 0) {
      msg += ` ${JSON.stringify(metadata)}`;
    }
    return msg;
  })
);

const fileFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.json()
);

// Create Winston logger
export const logger = winston.createLogger({
  level: env.LOG_LEVEL,
  defaultMeta: { service: 'linkedin-content-manager' },
  transports: [
    // Console output (colorful in dev, plain in prod)
    new winston.transports.Console({
      format: isDevelopment ? consoleFormat : winston.format.simple(),
    }),
    
    // File output (JSON format)
    new winston.transports.File({
      filename: paths.logFile,
      format: fileFormat,
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    }),
  ],
  // Handle uncaught exceptions
  exceptionHandlers: [
    new winston.transports.File({ filename: path.join(paths.logs, 'exceptions.log') }),
  ],
  // Handle unhandled promise rejections
  rejectionHandlers: [
    new winston.transports.File({ filename: path.join(paths.logs, 'rejections.log') }),
  ],
});

// Export convenience methods
export const log = {
  debug: (message: string, meta?: object) => logger.debug(message, meta),
  info: (message: string, meta?: object) => logger.info(message, meta),
  warn: (message: string, meta?: object) => logger.warn(message, meta),
  error: (message: string, meta?: object) => logger.error(message, meta),
};
