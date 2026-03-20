import { scheduler } from '../services/SchedulerService';
import { initDatabase } from '../config/database';
import { logger } from '../utils/logger';

// Initialize database
initDatabase();

// Run once and exit
logger.info('Starting one-time scheduler run...');

scheduler.runOnce()
  .then(() => {
    logger.info('Scheduler run completed');
    process.exit(0);
  })
  .catch((error) => {
    logger.error('Scheduler failed:', error);
    process.exit(1);
  });
