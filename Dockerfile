FROM node:20-alpine AS base

WORKDIR /app

# Install pnpm or we are using npm workspaces? We used npm workspaces.
COPY package.json package-lock.json ./
COPY tsconfig.base.json ./

# Copy all package.json files
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json ./apps/worker/
COPY apps/scheduler/package.json ./apps/scheduler/
COPY packages/config/package.json ./packages/config/
COPY packages/database/package.json ./packages/database/
COPY packages/logger/package.json ./packages/logger/
COPY packages/queue/package.json ./packages/queue/
COPY packages/telemetry/package.json ./packages/telemetry/
COPY packages/validation/package.json ./packages/validation/
COPY packages/shared/package.json ./packages/shared/

RUN npm install

# Copy source
COPY . .

# Generate Prisma Client
RUN npm run db:generate --workspace=@job-queue/database

# Build all workspaces
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
COPY --from=base /app ./

CMD ["node", "apps/api/dist/index.js"]
