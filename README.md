# Distributed Job Queue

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
```bash
docker compose up --build
```

Wait for the services to start, then submit a job:
```bash
curl -X POST http://localhost:3000/api/v1/jobs \
  -H "Content-Type: application/json" \
  -d '{"queue": "email", "type": "send-welcome", "payload": {"userId": "123"}}'
```

## Documentation
- [Architecture](docs/architecture/ARCHITECTURE.md)
- [Design Decisions](docs/architecture/DESIGN.md)
- [Performance](docs/performance/PERFORMANCE.md)
- [Security](docs/architecture/SECURITY.md)
- [ADRs](docs/adr/)
