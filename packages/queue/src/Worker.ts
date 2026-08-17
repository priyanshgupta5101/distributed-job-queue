import { redis, redisSub } from './redis';
import { prisma, JobState } from '@job-queue/database';
import { logger } from '@job-queue/logger';
import { randomUUID } from 'crypto';

export type ProcessFunction = (job: JobState) => Promise<any>;

export interface WorkerOptions {
  queue: string;
  concurrency?: number;
  pollInterval?: number;
}

export class Worker {
  public id: string;
  private queue: string;
  private processFn: ProcessFunction;
  private concurrency: number;
  private pollInterval: number;
  private activeJobs: Map<string, Promise<void>>;
  private isShuttingDown: boolean;
  private isPaused: boolean;
  private pollTimer: NodeJS.Timeout | null;

  constructor(options: WorkerOptions, processFn: ProcessFunction) {
    this.id = randomUUID();
    this.queue = options.queue;
    this.processFn = processFn;
    this.concurrency = options.concurrency || 10;
    this.pollInterval = options.pollInterval || 1000;
    this.activeJobs = new Map();
    this.isShuttingDown = false;
    this.isPaused = false;
    this.pollTimer = null;
  }

  public async start() {
    logger.info({ workerId: this.id, queue: this.queue }, 'Starting worker');
    
    // Subscribe to new job events for faster wake up
    redisSub.subscribe(`queue:${this.queue}:new_job`);
    redisSub.on('message', (channel, message) => {
      if (channel === `queue:${this.queue}:new_job` && !this.isShuttingDown) {
        this.poll();
      }
    });

    this.poll();
  }

  private async poll() {
    if (this.isShuttingDown || this.isPaused) return;

    // Check if we have capacity
    if (this.activeJobs.size >= this.concurrency) {
      return; // Will be triggered again when a job completes
    }

    try {
      const now = Date.now();
      const timeout = 30000; // default 30s lock
      const jobId = await redis.claimJob(this.queue, now, timeout, this.id);

      if (jobId) {
        logger.debug({ jobId, workerId: this.id }, 'Claimed job');
        const jobPromise = this.processJob(jobId);
        this.activeJobs.set(jobId, jobPromise);
        
        jobPromise.finally(() => {
          this.activeJobs.delete(jobId);
          this.poll(); // Try to get next job
        });

        // Loop immediately to claim another job if capacity allows
        if (this.activeJobs.size < this.concurrency) {
          setImmediate(() => this.poll());
        }
      } else {
        // No job found, schedule next poll
        if (!this.pollTimer) {
          this.pollTimer = setTimeout(() => {
            this.pollTimer = null;
            this.poll();
          }, this.pollInterval);
        }
      }
    } catch (error) {
      logger.error({ error, workerId: this.id }, 'Error during polling');
      setTimeout(() => this.poll(), this.pollInterval * 2); // Backoff on error
    }
  }

  private async processJob(jobId: string) {
    let job: JobState | null = null;
    let heartbeatTimer: NodeJS.Timeout | null = null;
    try {
      job = await prisma.jobState.findUnique({ where: { id: jobId } });
      if (!job) {
        logger.warn({ jobId }, 'Job claimed but not found in DB');
        await redis.completeJob(this.queue, jobId, this.id);
        return;
      }

      if (job.status === 'CANCELLED') {
         await redis.completeJob(this.queue, jobId, this.id);
         return;
      }

      await prisma.jobState.update({
        where: { id: jobId },
        data: {
          status: 'PROCESSING',
          startedAt: new Date(),
          workerId: this.id,
          attempts: { increment: 1 }
        }
      });

      // Start heartbeat to extend lease
      const leaseInterval = Math.max(1000, Math.floor((job.timeout * 0.8)));
      heartbeatTimer = setInterval(async () => {
        try {
          const newExpiry = Date.now() + job!.timeout;
          await redis.extendLease(this.queue, jobId, this.id, newExpiry);
        } catch (e) {
          logger.error({ error: e, jobId }, 'Failed to extend lease');
        }
      }, leaseInterval);

      // Execute job
      await this.processFn(job);

      // Complete successfully
      await prisma.jobState.update({
        where: { id: jobId },
        data: { status: 'COMPLETED', completedAt: new Date() }
      });
      await redis.completeJob(this.queue, jobId, this.id);
      logger.info({ jobId, type: job.type }, 'Job completed successfully');

    } catch (error: any) {
      logger.error({ error, jobId }, 'Job failed');
      await this.handleJobFailure(job, jobId, error);
    } finally {
      if (heartbeatTimer) clearInterval(heartbeatTimer);
    }
  }

  private async handleJobFailure(job: JobState | null, jobId: string, error: Error) {
    if (!job) {
      await redis.completeJob(this.queue, jobId, this.id);
      return;
    }

    const currentAttempt = job.attempts + 1; // It was incremented at start, but wait, DB is already updated
    // DB state has current attempts.
    const dbJob = await prisma.jobState.findUnique({ where: { id: jobId }});
    const attempts = dbJob?.attempts || job.attempts;

    if (attempts >= job.maxAttempts) {
      // Dead Letter
      await prisma.$transaction([
        prisma.jobState.update({
          where: { id: jobId },
          data: { status: 'DEAD_LETTER', failedAt: new Date(), lastError: error.message }
        }),
        prisma.deadLetter.create({
          data: {
            jobId: jobId,
            queue: job.queue,
            type: job.type,
            payload: job.payload as any,
            lastError: error.message,
          }
        })
      ]);
      await redis.completeJob(this.queue, jobId, this.id);
      logger.warn({ jobId }, 'Job moved to Dead Letter Queue');
    } else {
      // Retry with Exponential Backoff
      const baseDelay = 1000;
      const backoffMs = baseDelay * Math.pow(2, attempts) + (Math.random() * 500); // with jitter
      const nextAvailableAt = new Date(Date.now() + backoffMs);

      await prisma.jobState.update({
        where: { id: jobId },
        data: {
          status: 'RETRYING',
          lastError: error.message,
          availableAt: nextAvailableAt
        }
      });

      // Move back to delayed queue
      await redis.completeJob(this.queue, jobId, this.id);
      await redis.zadd(`queue:${job.queue}:delayed`, nextAvailableAt.getTime(), jobId);
      logger.info({ jobId, nextAvailableAt, attempts }, 'Job scheduled for retry');
    }
  }

  public async shutdown() {
    this.isShuttingDown = true;
    logger.info({ workerId: this.id }, 'Worker shutting down, waiting for active jobs...');
    if (this.pollTimer) clearTimeout(this.pollTimer);
    redisSub.unsubscribe(`queue:${this.queue}:new_job`);
    
    const activeJobsPromises = Array.from(this.activeJobs.values());
    await Promise.allSettled(activeJobsPromises);
    
    logger.info({ workerId: this.id }, 'All active jobs finished. Worker shutdown complete.');
  }
}
