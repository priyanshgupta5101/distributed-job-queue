import Fastify from 'fastify';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { config } from '@job-queue/config';
import { logger } from '@job-queue/logger';
import { JobManager } from '@job-queue/queue';
import { prisma } from '@job-queue/database';
import { z } from 'zod';

const fastify = Fastify({
  logger: logger as any,
  disableRequestLogging: true
});

fastify.register(cors, { origin: '*' });

fastify.register(swagger, {
  openapi: {
    info: {
      title: 'Distributed Job Queue API',
      version: '1.0.0'
    },
  }
});
fastify.register(swaggerUi, {
  routePrefix: '/docs'
});

fastify.addHook('onRequest', (req, reply, done) => {
  req.log.info({ method: req.method, url: req.url }, 'Incoming request');
  done();
});

fastify.addHook('onResponse', (req, reply, done) => {
  req.log.info({ method: req.method, url: req.url, status: reply.statusCode, time: reply.getResponseTime() }, 'Request completed');
  done();
});

const jobSchema = z.object({
  queue: z.string(),
  type: z.string(),
  payload: z.any(),
  priority: z.number().optional(),
  maxAttempts: z.number().optional(),
  availableAt: z.string().optional(),
  timeout: z.number().optional(),
  idempotencyKey: z.string().optional(),
});

fastify.post('/api/v1/jobs', async (request, reply) => {
  try {
    const body = jobSchema.parse(request.body);
    const job = await JobManager.addJob({
      queue: body.queue,
      type: body.type,
      payload: body.payload,
      priority: body.priority,
      maxAttempts: body.maxAttempts,
      availableAt: body.availableAt ? new Date(body.availableAt) : undefined,
      timeout: body.timeout,
      idempotencyKey: body.idempotencyKey,
    });
    return reply.status(201).send({ success: true, data: job });
  } catch (error: any) {
    return reply.status(400).send({
      success: false,
      error: { code: 'INVALID_REQUEST', message: error.message }
    });
  }
});

fastify.post('/api/v1/jobs/:id/cancel', async (request, reply) => {
  const { id } = request.params as { id: string };
  const cancelled = await JobManager.cancelJob(id);
  if (!cancelled) {
    return reply.status(400).send({
      success: false,
      error: { code: 'CANNOT_CANCEL', message: 'Job cannot be cancelled' }
    });
  }
  return reply.send({ success: true, data: { status: 'CANCELLED' } });
});

fastify.get('/api/v1/dead-letter', async (request, reply) => {
  const deadLetters = await prisma.deadLetter.findMany({
    orderBy: { failedAt: 'desc' },
    take: 100
  });
  return reply.send({ success: true, data: deadLetters });
});

fastify.get('/api/v1/metrics', async (request, reply) => {
  const pending = await prisma.jobState.count({ where: { status: 'PENDING' }});
  const queued = await prisma.jobState.count({ where: { status: 'QUEUED' }});
  const processing = await prisma.jobState.count({ where: { status: 'PROCESSING' }});
  const completed = await prisma.jobState.count({ where: { status: 'COMPLETED' }});
  const failed = await prisma.jobState.count({ where: { status: 'FAILED' }});
  const deadLetter = await prisma.jobState.count({ where: { status: 'DEAD_LETTER' }});

  return reply.send({
    success: true,
    data: { pending, queued, processing, completed, failed, deadLetter }
  });
});

const start = async () => {
  try {
    await fastify.listen({ port: config.PORT, host: '0.0.0.0' });
    logger.info(`Server listening on port ${config.PORT}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();
