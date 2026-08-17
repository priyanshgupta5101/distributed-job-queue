import { logger } from '@job-queue/logger';
import { Scheduler } from '@job-queue/queue';

const QUEUES = ['email', 'data-processing', 'reports'];

async function start() {
  logger.info('Starting scheduler process...');
  
  const scheduler = new Scheduler(QUEUES, 5000);
  await scheduler.start();

  // Graceful shutdown
  const shutdown = async () => {
    logger.info('Received termination signal. Shutting down scheduler gracefully...');
    scheduler.stop();
    logger.info('Shutdown complete.');
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start().catch(err => {
  logger.error({ err }, 'Failed to start scheduler');
  process.exit(1);
});
