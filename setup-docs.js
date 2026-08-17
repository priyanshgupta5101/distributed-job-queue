const fs = require('fs');
const path = require('path');

const rootDir = __dirname;

const files = {
  'README.md': `# Distributed Job Queue

A production-grade distributed job-processing platform conceptually comparable to Celery, BullMQ, and SQS.

![Architecture Diagram](./docs/architecture/diagram.png)

## Features
- **Job Submission** via Fastify REST API
- **Priority Queues** using Redis Sorted Sets
- **Delayed/Scheduled Jobs**
- **Retry with Exponential Backoff & Jitter**
- **Dead-Letter Queue (DLQ)**
- **Worker Heartbeats & Leases** to guarantee at-least-once delivery
- **Idempotency** via PostgreSQL unique constraints
- **Concurrent Workers** with configurable backpressure
- **Graceful Shutdown**
- **Horizontal Scaling** without central worker coordination

## Tech Stack
- **Backend:** TypeScript, Node.js, Fastify, Zod
- **Queue/Coordination:** Redis (Sorted Sets, Lua Scripts)
- **Database:** PostgreSQL (Prisma)
- **Infrastructure:** Docker, Docker Compose

## Quick Start
\`\`\`bash
docker compose up --build
\`\`\`

Wait for the services to start, then submit a job:
\`\`\`bash
curl -X POST http://localhost:3000/api/v1/jobs \\
  -H "Content-Type: application/json" \\
  -d '{"queue": "email", "type": "send-welcome", "payload": {"userId": "123"}}'
\`\`\`

## Documentation
- [Architecture](docs/architecture/ARCHITECTURE.md)
- [Design Decisions](docs/architecture/DESIGN.md)
- [Performance](docs/performance/PERFORMANCE.md)
- [Security](docs/architecture/SECURITY.md)
- [ADRs](docs/adr/)
`,

  'docs/architecture/ARCHITECTURE.md': `# Architecture

## System Components
1. **API Server:** Fastify REST API for job submission, cancellation, and metrics.
2. **Worker:** Node.js process that polls Redis using atomic Lua scripts. It claims jobs, processes them, and sends heartbeats.
3. **Scheduler:** Node.js process that promotes delayed jobs into the executable queue and recovers stalled jobs (abandoned by crashed workers).
4. **Redis:** Fast coordination layer. Maintains \`queue:wait\`, \`queue:active\`, and \`queue:delayed\` sorted sets.
5. **PostgreSQL:** Source of truth for job state, history, and Dead Letter Queue.

## Data Flow
1. API receives job payload.
2. API inserts job into PostgreSQL with \`PENDING\` or \`SCHEDULED\` state (handles idempotency key uniqueness).
3. API pushes job ID to Redis \`queue:wait\` or \`queue:delayed\`.
4. API publishes a message to \`queue:new_job\` channel.
5. Worker (either polling or woken up by pub/sub) executes Lua \`claimJob\` script.
6. Redis atomically pops the lowest score from \`queue:wait\` and adds it to \`queue:active\` with a lock expiration timestamp.
7. Worker updates PostgreSQL state to \`PROCESSING\`.
8. Worker processes the job and sends periodic heartbeats to extend the lease in Redis.
9. Upon completion, Worker updates PostgreSQL to \`COMPLETED\` and removes the job from Redis \`queue:active\`.
`,

  'docs/architecture/DESIGN.md': `# Design

## Reliability
- **What happens when Redis crashes?** The API will fail to accept new jobs synchronously (if designed as strongly consistent). Workers will backoff. Upon restart, Redis state needs to be rebuilt from PostgreSQL, or we rely on Redis persistence (AOF/RDB).
- **What happens when PostgreSQL crashes?** Job state cannot be durably written. API will return 5xx. Workers will pause processing if they cannot mark jobs as processing/completed.
- **What happens when a worker crashes?** The job remains in \`queue:active\` in Redis. The lock expires. The Scheduler's \`recoverStalled\` Lua script detects the expired lock and moves the job back to \`queue:wait\`.

## Delivery semantics
- **Is delivery at-most-once, at-least-once, or exactly-once?** At-least-once.
- **Why?** If a worker executes the side effect (e.g., sending an email) but crashes before updating Redis/Postgres, the scheduler will recover the job and another worker will process it again.
- **Implications:** Consumers of this queue MUST design their job handlers to be idempotent.

## Concurrency
- **Can two workers process the same job?** No. Job claiming is atomic via a Lua script.
- **How is job claiming made atomic?** The Lua script executes inside Redis synchronously, ensuring \`ZPOPMIN\` and \`ZADD\` happen without interleaving.

## Idempotency
- **How are duplicate submissions handled?** The API relies on a PostgreSQL \`@unique\` constraint on \`idempotencyKey\`.

## Recovery
- **How are abandoned jobs detected?** The Scheduler polls \`queue:active\` for jobs whose scores (lock expiration timestamps) are less than \`Date.now()\`.
`,

  'docs/adr/ADR-001.md': `# ADR-001: Redis vs PostgreSQL responsibilities

## Context
We need a distributed job queue. We can use PostgreSQL for everything (SKIP LOCKED), or Redis for everything, or a hybrid.

## Decision
Use a hybrid approach. PostgreSQL stores durable job state, history, and DLQ. Redis handles fast atomic queuing, priority sorting, and active worker leases.

## Trade-offs
- **Pros:** Fast queue operations without thrashing the DB. DB remains clean and queryable for dashboards.
- **Cons:** Dual-write complexity. Possibility of Redis and Postgres getting out of sync (requires reconciliation).
`,

  'docs/adr/ADR-002.md': `# ADR-002: At-least-once delivery model

## Context
Worker crashes can lead to stuck jobs.

## Decision
Implement lease-based visibility timeouts. When a worker claims a job, it gets a lease. It must heartbeat to extend it. If it dies, the lease expires and the job is requeued.

## Consequences
Delivery is strictly at-least-once. Job processors must be idempotent.
`,

  'docs/adr/ADR-003.md': `# ADR-003: Job claiming strategy

## Context
Multiple workers competing for jobs.

## Decision
Use Redis Lua scripts. The script reads the lowest score from \`queue:wait\` (ZSET), removes it, and adds it to \`queue:active\` (ZSET) with a score of \`now + timeout\`.
`
};

for (const [filepath, content] of Object.entries(files)) {
  fs.writeFileSync(path.join(rootDir, filepath), content);
}

console.log('Docs generated successfully.');
