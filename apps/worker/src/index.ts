import { config } from '@job-queue/config';
import { logger } from '@job-queue/logger';
import { Worker } from '@job-queue/queue';

const QUEUES = ['email', 'data-processing', 'reports'];

async function simulateJobWork(job: any) {
  logger.info({ jobId: job.id, type: job.type }, 'Working on job');
  
  // Simulate processing time
  await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 2000));
  
  // Simulate random failure (10% chance)
  if (Math.random() < 0.1) {
    throw new Error('Random simulated failure');
  }
}

const workers: Worker[] = [];

async function start() {
  logger.info('Starting worker process...');
  
  for (const queue of QUEUES) {
    const worker = new Worker({
      queue,
      concurrency: config.WORKER_CONCURRENCY,
    }, simulateJobWork);
    
    workers.push(worker);
    await worker.start();
  }

  // Graceful shutdown
  const shutdown = async () => {
    logger.info('Received termination signal. Shutting down workers gracefully...');
    await Promise.all(workers.map(w => w.shutdown()));
    logger.info('Shutdown complete.');
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start().catch(err => {
  logger.error({ err }, 'Failed to start worker');
  process.exit(1);
});
