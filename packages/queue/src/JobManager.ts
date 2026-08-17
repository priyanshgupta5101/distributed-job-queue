import { prisma, JobState } from '@job-queue/database';
import { redis } from './redis';
import { logger } from '@job-queue/logger';
import { defineLuaCommands } from './lua';

// Initialize Lua scripts
defineLuaCommands();

export interface AddJobOptions {
  queue: string;
  type: string;
  payload: any;
  priority?: number;
  maxAttempts?: number;
  availableAt?: Date;
  timeout?: number;
  idempotencyKey?: string;
}

export class JobManager {
  static async addJob(options: AddJobOptions): Promise<JobState | null> {
    const {
      queue,
      type,
      payload,
      priority = 5,
      maxAttempts = 3,
      availableAt = new Date(),
      timeout = 30000,
      idempotencyKey,
    } = options;

    try {
      // 1. Insert into PostgreSQL
      // Handled idempotent insert via catching unique constraint violation
      let job: JobState;
      try {
        job = await prisma.jobState.create({
          data: {
            queue,
            type,
            payload,
            priority,
            maxAttempts,
            availableAt,
            timeout,
            idempotencyKey,
            status: availableAt > new Date() ? 'SCHEDULED' : 'QUEUED',
          },
        });
      } catch (error: any) {
        if (error.code === 'P2002' && error.meta?.target?.includes('idempotencyKey')) {
          logger.info({ idempotencyKey }, 'Job already exists due to idempotency key.');
          return prisma.jobState.findUnique({ where: { idempotencyKey } });
        }
        throw error;
      }

      // 2. Add to Redis
      const isDelayed = job.availableAt > new Date();
      if (isDelayed) {
        await redis.zadd(`queue:${queue}:delayed`, job.availableAt.getTime(), job.id);
      } else {
        // Priority + timestamp to maintain FIFO inside same priority
        // Score: priority is primary sort, timestamp secondary.
        // Assuming priority 1-10.
        // E.g. score = priority * 1e13 + timestamp
        const score = (job.priority * 10000000000000) + job.createdAt.getTime();
        await redis.zadd(`queue:${queue}:wait`, score, job.id);
      }

      logger.info({ jobId: job.id, queue, type, isDelayed }, 'Job submitted successfully');
      
      // Publish event that a new job is available to wake up idle workers
      if (!isDelayed) {
        await redis.publish(`queue:${queue}:new_job`, '1');
      }

      return job;
    } catch (error) {
      logger.error({ error, options }, 'Failed to add job');
      throw error;
    }
  }

  static async cancelJob(jobId: string): Promise<boolean> {
    const job = await prisma.jobState.findUnique({ where: { id: jobId } });
    if (!job) return false;

    if (['COMPLETED', 'FAILED', 'DEAD_LETTER', 'CANCELLED'].includes(job.status)) {
      return false; // Already finished
    }

    await prisma.jobState.update({
      where: { id: jobId },
      data: { status: 'CANCELLED', updatedAt: new Date() },
    });

    await redis.zrem(`queue:${job.queue}:wait`, jobId);
    await redis.zrem(`queue:${job.queue}:delayed`, jobId);
    
    // Note: if job is in 'active', we cannot easily cancel a running Node process
    // But worker can check DB status periodically or we just let it finish/fail

    return true;
  }
}
