# Design

## Reliability
- **What happens when Redis crashes?** The API will fail to accept new jobs synchronously (if designed as strongly consistent). Workers will backoff. Upon restart, Redis state needs to be rebuilt from PostgreSQL, or we rely on Redis persistence (AOF/RDB).
- **What happens when PostgreSQL crashes?** Job state cannot be durably written. API will return 5xx. Workers will pause processing if they cannot mark jobs as processing/completed.
- **What happens when a worker crashes?** The job remains in `queue:active` in Redis. The lock expires. The Scheduler's `recoverStalled` Lua script detects the expired lock and moves the job back to `queue:wait`.

## Delivery semantics
- **Is delivery at-most-once, at-least-once, or exactly-once?** At-least-once.
- **Why?** If a worker executes the side effect (e.g., sending an email) but crashes before updating Redis/Postgres, the scheduler will recover the job and another worker will process it again.
- **Implications:** Consumers of this queue MUST design their job handlers to be idempotent.

## Concurrency
- **Can two workers process the same job?** No. Job claiming is atomic via a Lua script.
- **How is job claiming made atomic?** The Lua script executes inside Redis synchronously, ensuring `ZPOPMIN` and `ZADD` happen without interleaving.

## Idempotency
- **How are duplicate submissions handled?** The API relies on a PostgreSQL `@unique` constraint on `idempotencyKey`.

## Recovery
- **How are abandoned jobs detected?** The Scheduler polls `queue:active` for jobs whose scores (lock expiration timestamps) are less than `Date.now()`.
