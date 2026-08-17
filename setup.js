const fs = require('fs');
const path = require('path');

const rootDir = __dirname;

const directories = [
  'apps/api/src/routes',
  'apps/api/src/controllers',
  'apps/worker/src',
  'apps/scheduler/src',
  'apps/dashboard/src/app',
  'packages/config/src',
  'packages/database/src',
  'packages/database/prisma',
  'packages/queue/src',
  'packages/telemetry/src',
  'packages/logger/src',
  'packages/validation/src',
  'packages/shared/src',
  'tests/unit',
  'tests/integration',
  'tests/e2e',
  'tests/concurrency',
  'tests/failure',
  'infrastructure/docker',
  'infrastructure/kubernetes',
  'infrastructure/monitoring/prometheus',
  'infrastructure/monitoring/grafana/provisioning/dashboards',
  'infrastructure/monitoring/grafana/provisioning/datasources',
  'docs/architecture',
  'docs/adr',
  'docs/api',
  'docs/operations',
  'docs/performance',
  'scripts'
];

directories.forEach(dir => {
  fs.mkdirSync(path.join(rootDir, dir), { recursive: true });
});

const files = {
  'package.json': JSON.stringify({
    name: 'distributed-job-queue',
    private: true,
    workspaces: ['apps/*', 'packages/*'],
    scripts: {
      "build": "npm run build --workspaces --if-present",
      "test": "npm run test --workspaces --if-present",
      "lint": "npm run lint --workspaces --if-present",
      "format": "prettier --write \"**/*.{ts,tsx,js,json,md}\"",
      "dev:api": "npm run dev --workspace=@job-queue/api",
      "dev:worker": "npm run dev --workspace=@job-queue/worker",
      "dev:scheduler": "npm run dev --workspace=@job-queue/scheduler",
      "dev:dashboard": "npm run dev --workspace=@job-queue/dashboard"
    },
    devDependencies: {
      "typescript": "^5.4.0",
      "prettier": "^3.2.0"
    }
  }, null, 2),
  
  'tsconfig.base.json': JSON.stringify({
    "compilerOptions": {
      "target": "ES2022",
      "module": "CommonJS",
      "moduleResolution": "node",
      "strict": true,
      "esModuleInterop": true,
      "skipLibCheck": true,
      "forceConsistentCasingInFileNames": true,
      "composite": true,
      "declaration": true,
      "declarationMap": true
    }
  }, null, 2),

  'packages/config/package.json': JSON.stringify({
    name: '@job-queue/config',
    version: '1.0.0',
    main: 'src/index.js',
    types: 'src/index.d.ts',
    scripts: { "build": "tsc", "dev": "tsc -w" },
    dependencies: { "dotenv": "^16.4.0", "zod": "^3.22.0" },
    devDependencies: { "typescript": "^5.4.0" }
  }, null, 2),

  'packages/config/tsconfig.json': JSON.stringify({
    "extends": "../../tsconfig.base.json",
    "compilerOptions": { "outDir": "./dist", "rootDir": "./src" },
    "include": ["src/**/*"]
  }, null, 2),

  'packages/logger/package.json': JSON.stringify({
    name: '@job-queue/logger',
    version: '1.0.0',
    main: 'src/index.js',
    types: 'src/index.d.ts',
    scripts: { "build": "tsc", "dev": "tsc -w" },
    dependencies: { "pino": "^8.19.0" },
    devDependencies: { "typescript": "^5.4.0", "@types/pino": "^7.0.5" }
  }, null, 2),

  'packages/logger/tsconfig.json': JSON.stringify({
    "extends": "../../tsconfig.base.json",
    "compilerOptions": { "outDir": "./dist", "rootDir": "./src" },
    "include": ["src/**/*"]
  }, null, 2),

  'packages/telemetry/package.json': JSON.stringify({
    name: '@job-queue/telemetry',
    version: '1.0.0',
    main: 'src/index.js',
    types: 'src/index.d.ts',
    scripts: { "build": "tsc", "dev": "tsc -w" },
    dependencies: {
      "@opentelemetry/sdk-node": "^0.49.0",
      "@opentelemetry/api": "^1.8.0"
    },
    devDependencies: { "typescript": "^5.4.0" }
  }, null, 2),

  'packages/telemetry/tsconfig.json': JSON.stringify({
    "extends": "../../tsconfig.base.json",
    "compilerOptions": { "outDir": "./dist", "rootDir": "./src" },
    "include": ["src/**/*"]
  }, null, 2),

  'packages/validation/package.json': JSON.stringify({
    name: '@job-queue/validation',
    version: '1.0.0',
    main: 'src/index.js',
    types: 'src/index.d.ts',
    scripts: { "build": "tsc", "dev": "tsc -w" },
    dependencies: { "zod": "^3.22.0" },
    devDependencies: { "typescript": "^5.4.0" }
  }, null, 2),

  'packages/validation/tsconfig.json': JSON.stringify({
    "extends": "../../tsconfig.base.json",
    "compilerOptions": { "outDir": "./dist", "rootDir": "./src" },
    "include": ["src/**/*"]
  }, null, 2),

  'packages/database/package.json': JSON.stringify({
    name: '@job-queue/database',
    version: '1.0.0',
    main: 'src/index.js',
    types: 'src/index.d.ts',
    scripts: {
      "build": "tsc",
      "dev": "tsc -w",
      "db:generate": "prisma generate",
      "db:push": "prisma db push"
    },
    dependencies: {
      "@prisma/client": "^5.10.0"
    },
    devDependencies: {
      "typescript": "^5.4.0",
      "prisma": "^5.10.0"
    }
  }, null, 2),

  'packages/database/tsconfig.json': JSON.stringify({
    "extends": "../../tsconfig.base.json",
    "compilerOptions": { "outDir": "./dist", "rootDir": "./src" },
    "include": ["src/**/*"]
  }, null, 2),

  'packages/queue/package.json': JSON.stringify({
    name: '@job-queue/queue',
    version: '1.0.0',
    main: 'src/index.js',
    types: 'src/index.d.ts',
    scripts: { "build": "tsc", "dev": "tsc -w" },
    dependencies: {
      "ioredis": "^5.3.2",
      "@job-queue/database": "*",
      "@job-queue/config": "*",
      "@job-queue/logger": "*",
      "@job-queue/telemetry": "*"
    },
    devDependencies: { "typescript": "^5.4.0" }
  }, null, 2),

  'packages/queue/tsconfig.json': JSON.stringify({
    "extends": "../../tsconfig.base.json",
    "compilerOptions": { "outDir": "./dist", "rootDir": "./src" },
    "include": ["src/**/*"]
  }, null, 2),

  'packages/shared/package.json': JSON.stringify({
    name: '@job-queue/shared',
    version: '1.0.0',
    main: 'src/index.js',
    types: 'src/index.d.ts',
    scripts: { "build": "tsc", "dev": "tsc -w" },
    dependencies: {},
    devDependencies: { "typescript": "^5.4.0" }
  }, null, 2),

  'packages/shared/tsconfig.json': JSON.stringify({
    "extends": "../../tsconfig.base.json",
    "compilerOptions": { "outDir": "./dist", "rootDir": "./src" },
    "include": ["src/**/*"]
  }, null, 2),

  'apps/api/package.json': JSON.stringify({
    name: '@job-queue/api',
    version: '1.0.0',
    scripts: {
      "build": "tsc",
      "dev": "ts-node-dev --respawn --transpile-only src/index.ts",
      "start": "node dist/index.js"
    },
    dependencies: {
      "fastify": "^4.26.0",
      "fastify-plugin": "^4.5.1",
      "@fastify/swagger": "^8.14.0",
      "@fastify/swagger-ui": "^3.0.0",
      "@fastify/cors": "^9.0.1",
      "@job-queue/queue": "*",
      "@job-queue/database": "*",
      "@job-queue/config": "*",
      "@job-queue/logger": "*",
      "@job-queue/validation": "*",
      "zod": "^3.22.0"
    },
    devDependencies: {
      "typescript": "^5.4.0",
      "ts-node-dev": "^2.0.0",
      "@types/node": "^20.0.0"
    }
  }, null, 2),

  'apps/api/tsconfig.json': JSON.stringify({
    "extends": "../../tsconfig.base.json",
    "compilerOptions": { "outDir": "./dist", "rootDir": "./src" },
    "include": ["src/**/*"]
  }, null, 2),

  'apps/worker/package.json': JSON.stringify({
    name: '@job-queue/worker',
    version: '1.0.0',
    scripts: {
      "build": "tsc",
      "dev": "ts-node-dev --respawn --transpile-only src/index.ts",
      "start": "node dist/index.js"
    },
    dependencies: {
      "@job-queue/queue": "*",
      "@job-queue/database": "*",
      "@job-queue/config": "*",
      "@job-queue/logger": "*",
      "@job-queue/telemetry": "*"
    },
    devDependencies: {
      "typescript": "^5.4.0",
      "ts-node-dev": "^2.0.0",
      "@types/node": "^20.0.0"
    }
  }, null, 2),

  'apps/worker/tsconfig.json': JSON.stringify({
    "extends": "../../tsconfig.base.json",
    "compilerOptions": { "outDir": "./dist", "rootDir": "./src" },
    "include": ["src/**/*"]
  }, null, 2),

  'apps/scheduler/package.json': JSON.stringify({
    name: '@job-queue/scheduler',
    version: '1.0.0',
    scripts: {
      "build": "tsc",
      "dev": "ts-node-dev --respawn --transpile-only src/index.ts",
      "start": "node dist/index.js"
    },
    dependencies: {
      "@job-queue/queue": "*",
      "@job-queue/config": "*",
      "@job-queue/logger": "*",
      "@job-queue/telemetry": "*"
    },
    devDependencies: {
      "typescript": "^5.4.0",
      "ts-node-dev": "^2.0.0",
      "@types/node": "^20.0.0"
    }
  }, null, 2),

  'apps/scheduler/tsconfig.json': JSON.stringify({
    "extends": "../../tsconfig.base.json",
    "compilerOptions": { "outDir": "./dist", "rootDir": "./src" },
    "include": ["src/**/*"]
  }, null, 2),
};

for (const [filepath, content] of Object.entries(files)) {
  fs.writeFileSync(path.join(rootDir, filepath), content);
}

console.log('Project scaffolded successfully.');
