import { redis } from './redis';
import { logger } from '@job-queue/logger';

export class Scheduler {
  private queues: string[];
  private interval: number;
  private isShuttingDown: boolean;
  private timer: NodeJS.Timeout | null;

  constructor(queues: string[], interval = 5000) {
    this.queues = queues;
    this.interval = interval;
    this.isShuttingDown = false;
    this.timer = null;
  }

  public async start() {
    logger.info({ queues: this.queues }, 'Starting scheduler');
    this.tick();
  }

  private async tick() {
    if (this.isShuttingDown) return;

    try {
      for (const queue of this.queues) {
        const now = Date.now();
        
        // 1. Promote delayed jobs that are due
        const promotedCount = await redis.promoteDelayed(queue, now);
        if (promotedCount > 0) {
          logger.info({ queue, count: promotedCount }, 'Promoted delayed jobs');
          // Notify workers there are new jobs
          await redis.publish(`queue:${queue}:new_job`, '1');
        }

        // 2. Recover stalled/abandoned jobs
        const recoveredCount = await redis.recoverStalled(queue, now);
        if (recoveredCount > 0) {
          logger.warn({ queue, count: recoveredCount }, 'Recovered stalled jobs');
          await redis.publish(`queue:${queue}:new_job`, '1');
        }
      }
    } catch (error) {
      logger.error({ error }, 'Error in scheduler tick');
    }

    if (!this.isShuttingDown) {
      this.timer = setTimeout(() => this.tick(), this.interval);
    }
  }

  public stop() {
    this.isShuttingDown = true;
    if (this.timer) {
      clearTimeout(this.timer);
    }
    logger.info('Scheduler stopped');
  }
}
