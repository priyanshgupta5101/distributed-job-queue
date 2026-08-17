# Architecture

## System Components
1. **API Server:** Fastify REST API for job submission, cancellation, and metrics.
2. **Worker:** Node.js process that polls Redis using atomic Lua scripts. It claims jobs, processes them, and sends heartbeats.
3. **Scheduler:** Node.js process that promotes delayed jobs into the executable queue and recovers stalled jobs (abandoned by crashed workers).
4. **Redis:** Fast coordination layer. Maintains `queue:wait`, `queue:active`, and `queue:delayed` sorted sets.
5. **PostgreSQL:** Source of truth for job state, history, and Dead Letter Queue.

## Data Flow
1. API receives job payload.
2. API inserts job into PostgreSQL with `PENDING` or `SCHEDULED` state (handles idempotency key uniqueness).
3. API pushes job ID to Redis `queue:wait` or `queue:delayed`.
4. API publishes a message to `queue:new_job` channel.
5. Worker (either polling or woken up by pub/sub) executes Lua `claimJob` script.
6. Redis atomically pops the lowest score from `queue:wait` and adds it to `queue:active` with a lock expiration timestamp.
7. Worker updates PostgreSQL state to `PROCESSING`.
8. Worker processes the job and sends periodic heartbeats to extend the lease in Redis.
9. Upon completion, Worker updates PostgreSQL to `COMPLETED` and removes the job from Redis `queue:active`.
