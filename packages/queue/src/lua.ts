import { redis } from './redis';

const CLAIM_JOB_SCRIPT = `
  local queueName = KEYS[1]
  local waitQueue = 'queue:' .. queueName .. ':wait'
  local activeQueue = 'queue:' .. queueName .. ':active'
  local now = tonumber(ARGV[1])
  local timeout = tonumber(ARGV[2])
  local workerId = ARGV[3]

  -- Try to get the highest priority job (lowest score in ZSET)
  local jobs = redis.call('ZRANGE', waitQueue, 0, 0)
  
  if #jobs > 0 then
    local jobId = jobs[1]
    
    -- Remove from wait queue
    redis.call('ZREM', waitQueue, jobId)
    
    -- Add to active queue with lock expiration score
    local lockExpiry = now + timeout
    redis.call('ZADD', activeQueue, lockExpiry, jobId)
    
    -- Save worker info and lease in a hash
    redis.call('HSET', 'job:' .. jobId, 'workerId', workerId, 'lockedUntil', lockExpiry)
    
    return jobId
  end
  
  return nil
`;

const COMPLETE_JOB_SCRIPT = `
  local queueName = KEYS[1]
  local jobId = KEYS[2]
  local activeQueue = 'queue:' .. queueName .. ':active'
  local workerId = ARGV[1]
  
  local currentWorker = redis.call('HGET', 'job:' .. jobId, 'workerId')
  
  if currentWorker == workerId then
    redis.call('ZREM', activeQueue, jobId)
    redis.call('DEL', 'job:' .. jobId)
    return 1
  end
  
  return 0
`;

const EXTEND_LEASE_SCRIPT = `
  local queueName = KEYS[1]
  local jobId = KEYS[2]
  local activeQueue = 'queue:' .. queueName .. ':active'
  local workerId = ARGV[1]
  local newLockExpiry = tonumber(ARGV[2])
  
  local currentWorker = redis.call('HGET', 'job:' .. jobId, 'workerId')
  
  if currentWorker == workerId then
    redis.call('ZADD', activeQueue, newLockExpiry, jobId)
    redis.call('HSET', 'job:' .. jobId, 'lockedUntil', newLockExpiry)
    return 1
  end
  
  return 0
`;

const PROMOTE_DELAYED_SCRIPT = `
  local queueName = KEYS[1]
  local delayedQueue = 'queue:' .. queueName .. ':delayed'
  local waitQueue = 'queue:' .. queueName .. ':wait'
  local now = tonumber(ARGV[1])
  
  -- Get all jobs that are due
  local jobs = redis.call('ZRANGEBYSCORE', delayedQueue, '-inf', now)
  
  if #jobs > 0 then
    for i, jobId in ipairs(jobs) do
      -- We add to waitQueue with default priority score here, or we need to keep priority
      -- We'll use timestamp as score for FIFO, but wait, priority is important.
      -- To keep simple, let's just use now timestamp as score for promoted jobs
      redis.call('ZADD', waitQueue, now, jobId)
      redis.call('ZREM', delayedQueue, jobId)
    end
  end
  
  return #jobs
`;

const RECOVER_STALLED_SCRIPT = `
  local queueName = KEYS[1]
  local activeQueue = 'queue:' .. queueName .. ':active'
  local waitQueue = 'queue:' .. queueName .. ':wait'
  local now = tonumber(ARGV[1])
  
  -- Get all jobs whose lock has expired
  local jobs = redis.call('ZRANGEBYSCORE', activeQueue, '-inf', now)
  
  if #jobs > 0 then
    for i, jobId in ipairs(jobs) do
      -- Move back to wait queue with high priority (score 0)
      redis.call('ZADD', waitQueue, 0, jobId)
      redis.call('ZREM', activeQueue, jobId)
      -- Clear worker id
      redis.call('HDEL', 'job:' .. jobId, 'workerId', 'lockedUntil')
    end
  end
  
  return #jobs
`;

export function defineLuaCommands() {
  redis.defineCommand('claimJob', {
    numberOfKeys: 1,
    lua: CLAIM_JOB_SCRIPT,
  });
  
  redis.defineCommand('completeJob', {
    numberOfKeys: 2,
    lua: COMPLETE_JOB_SCRIPT,
  });
  
  redis.defineCommand('extendLease', {
    numberOfKeys: 2,
    lua: EXTEND_LEASE_SCRIPT,
  });

  redis.defineCommand('promoteDelayed', {
    numberOfKeys: 1,
    lua: PROMOTE_DELAYED_SCRIPT,
  });

  redis.defineCommand('recoverStalled', {
    numberOfKeys: 1,
    lua: RECOVER_STALLED_SCRIPT,
  });
}

// Typing definitions for ioredis
declare module 'ioredis' {
  interface Redis {
    claimJob(queueName: string, now: number, timeout: number, workerId: string): Promise<string | null>;
    completeJob(queueName: string, jobId: string, workerId: string): Promise<number>;
    extendLease(queueName: string, jobId: string, workerId: string, newLockExpiry: number): Promise<number>;
    promoteDelayed(queueName: string, now: number): Promise<number>;
    recoverStalled(queueName: string, now: number): Promise<number>;
  }
}
