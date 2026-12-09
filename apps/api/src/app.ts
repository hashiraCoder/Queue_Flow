import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { getEnv, isAllowedOrigin } from './config/env.js';
import { createNonCriticalCache, type NonCriticalCache } from './infrastructure/cache/lru-cache.js';
import type { JobScheduler } from './infrastructure/jobs/boss.js';
import type { AuthContextResolver } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { createAuditRouter } from './modules/audit/audit.routes.js';
import { createAnalyticsRouter } from './modules/analytics/analytics.routes.js';
import { createAppointmentsRouter } from './modules/appointments/appointments.routes.js';
import { createAuthRouter, type AuthRouterOptions } from './modules/auth/auth.routes.js';
import { createBranchesRouter } from './modules/branches/branches.routes.js';
import {
  createCountersRouter,
  type CountersRouterOptions,
} from './modules/counters/counters.routes.js';
import type { EtaScheduler } from './modules/estimation/estimation.service.js';
import type { HealthDependencies } from './modules/health/health.controller.js';
import { createHealthRouter } from './modules/health/health.routes.js';
import { createIndustriesRouter } from './modules/industries/industries.routes.js';
import {
  createInvitationsRouter,
  type InvitationsRouterOptions,
} from './modules/invitations/invitations.routes.js';
import { createMembershipsRouter } from './modules/memberships/memberships.routes.js';
import { createNotificationsRouter } from './modules/notifications/notifications.routes.js';
import { createOrganizationsRouter } from './modules/organizations/organizations.routes.js';
import { createPublicRouter } from './modules/public/public.routes.js';
import { createQueuesRouter, type QueuesRouterOptions } from './modules/queues/queues.routes.js';
import { createServicesRouter } from './modules/services/services.routes.js';
import { createStaffRouter } from './modules/staff/staff.routes.js';
import {
  createTicketsRouter,
  type TicketsRouterOptions,
} from './modules/tickets/tickets.routes.js';
import { logger } from './shared/logger.js';
import { buildOpenApiDocument } from './shared/openapi.js';

export interface CreateAppOptions {
  healthDeps?: HealthDependencies;
  authOptions?: AuthRouterOptions;
  invitationsOptions?: InvitationsRouterOptions;
  queuesOptions?: QueuesRouterOptions;
  ticketsOptions?: TicketsRouterOptions;
  countersOptions?: CountersRouterOptions;
  publicCache?: NonCriticalCache;
  authResolver?: AuthContextResolver;
  onOutboxCommitted?: () => void;
  getJobScheduler?: () => JobScheduler | undefined;
  getEtaScheduler?: () => EtaScheduler | undefined;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const env = getEnv();
  const app = express();
  const publicCache =
    options.publicCache ??
    createNonCriticalCache({
      maxItems: env.LRU_CACHE_MAX_ITEMS,
      ttlMs: env.LRU_CACHE_TTL_MS,
    });

  app.disable('x-powered-by');
  if (env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }
  app.use(requestIdMiddleware);
  app.use(
    pinoHttp({
      logger,
      customProps: (_req, res) => ({
        requestId: res.locals.requestId,
      }),
    }),
  );
  app.use(
    helmet({
      contentSecurityPolicy: env.NODE_ENV === 'production' ? undefined : false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || isAllowedOrigin(origin, env)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key', 'X-Request-Id'],
    }),
  );
  app.use(cookieParser(env.COOKIE_SECRET));
  app.use(express.json({ limit: '1mb' }));

  const v1 = express.Router();
  v1.use('/health', createHealthRouter(options.healthDeps));
  v1.use('/', createIndustriesRouter());
  v1.use(
    '/auth',
    createAuthRouter({
      authResolver: options.authResolver,
      ...options.authOptions,
    }),
  );
  v1.use('/organizations', createOrganizationsRouter(options.authResolver));
  v1.use(
    '/',
    createInvitationsRouter({
      authResolver: options.authResolver,
      ...options.invitationsOptions,
    }),
  );
  v1.use('/', createMembershipsRouter(options.authResolver));
  v1.use((req, res, next) => {
    if (
      req.method !== 'GET' &&
      req.method !== 'HEAD' &&
      req.method !== 'OPTIONS' &&
      /\/(organizations|branches|services|queues|counters|staff)/.test(req.path)
    ) {
      res.on('finish', () => {
        if (res.statusCode < 400) {
          publicCache.clear();
        }
      });
    }
    next();
  });
  v1.use('/', createBranchesRouter(options.authResolver));
  v1.use('/', createServicesRouter(options.authResolver));
  v1.use('/', createStaffRouter(options.authResolver));
  v1.use(
    '/',
    createCountersRouter({
      authResolver: options.authResolver,
      onOutboxCommitted: options.onOutboxCommitted,
      getEtaScheduler: options.getEtaScheduler,
      ...options.countersOptions,
    }),
  );
  v1.use('/', createAuditRouter(options.authResolver));
  v1.use(
    '/',
    createQueuesRouter({
      authResolver: options.authResolver,
      onOutboxCommitted: options.onOutboxCommitted,
      getEtaScheduler: options.getEtaScheduler,
      ...options.queuesOptions,
    }),
  );
  v1.use(
    '/',
    createTicketsRouter({
      authResolver: options.authResolver,
      onOutboxCommitted: options.onOutboxCommitted,
      getJobScheduler: options.getJobScheduler,
      getEtaScheduler: options.getEtaScheduler,
      ...options.ticketsOptions,
    }),
  );
  v1.use('/', createPublicRouter(publicCache));
  v1.use('/notifications', createNotificationsRouter(options.authResolver));
  v1.use(
    '/',
    createAppointmentsRouter({
      authResolver: options.authResolver,
      onOutboxCommitted: options.onOutboxCommitted,
      getEtaScheduler: options.getEtaScheduler,
    }),
  );
  v1.use('/analytics', createAnalyticsRouter(options.authResolver));

  const openApiDoc = buildOpenApiDocument(env.API_PUBLIC_URL);
  v1.get('/openapi.json', (_req, res) => {
    res.status(200).json(openApiDoc);
  });
  v1.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiDoc));

  app.use('/api/v1', v1);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
