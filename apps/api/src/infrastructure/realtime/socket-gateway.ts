import { ROLES, type RealtimeEventEnvelope } from '@queueflow/shared-types';
import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { getEnv, isAllowedOrigin } from '../../config/env.js';
import {
  createPrismaAuthContextResolver,
  GUEST_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  type AuthContext,
  type AuthContextResolver,
} from '../../middleware/auth.js';
import type { RealtimeEmitter } from '../../modules/outbox/outbox-dispatcher.js';
import { sha256Hex } from '../../shared/crypto.js';
import { logger } from '../../shared/logger.js';
import { getPrisma } from '../database/prisma.js';

function parseCookieHeader(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

export interface RoomAuthorizer {
  canSubscribe(auth: AuthContext | null, room: string): Promise<boolean>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9-]+$/;

export function createPrismaRoomAuthorizer(): RoomAuthorizer {
  return {
    async canSubscribe(auth: AuthContext | null, room: string): Promise<boolean> {
      const colonIdx = room.indexOf(':');
      if (colonIdx <= 0) return false;
      const prefix = room.slice(0, colonIdx);
      const target = room.slice(colonIdx + 1);
      if (!target) return false;

      const prisma = getPrisma();

      if (prefix === 'display') {
        if (!SLUG_RE.test(target)) return false;
        const branch = await prisma.branch.findUnique({
          where: { slug: target },
          include: { organization: { select: { isActive: true } } },
        });
        return Boolean(branch && branch.isActive && branch.organization.isActive);
      }

      if (!UUID_RE.test(target)) return false;

      if (prefix === 'queue') {
        const queue = await prisma.queue.findUnique({
          where: { id: target },
          include: { service: { include: { branch: { include: { organization: true } } } } },
        });
        if (!queue) return false;
        if (
          queue.service.isActive &&
          queue.service.branch.isActive &&
          queue.service.branch.organization.isActive
        ) {
          return true;
        }
        return Boolean(
          auth?.user &&
          (auth.user.platformRole === ROLES.PLATFORM_SUPER_ADMIN ||
            auth.user.memberships.some((m) => m.organizationId === queue.organizationId)),
        );
      }

      if (!auth) return false;

      if (prefix === 'ticket') {
        const ticket = await prisma.ticket.findUnique({
          where: { id: target },
          select: {
            organizationId: true,
            branchId: true,
            ownerUserId: true,
            ownerGuestSessionId: true,
          },
        });
        if (!ticket) return false;

        if (auth.actorType === 'user' && auth.user) {
          if (ticket.ownerUserId === auth.user.id) return true;
          if (auth.user.platformRole === ROLES.PLATFORM_SUPER_ADMIN) return true;
          return auth.user.memberships.some(
            (m) =>
              m.organizationId === ticket.organizationId &&
              (m.branchId === null || m.branchId === ticket.branchId),
          );
        }

        if (auth.actorType === 'guest' && auth.guest) {
          return ticket.ownerGuestSessionId === auth.guest.id;
        }

        return false;
      }

      if (prefix === 'branch') {
        if (auth.actorType !== 'user' || !auth.user) return false;
        if (auth.user.platformRole === ROLES.PLATFORM_SUPER_ADMIN) return true;
        const branch = await prisma.branch.findUnique({
          where: { id: target },
          select: { organizationId: true },
        });
        if (!branch) return false;
        return auth.user.memberships.some(
          (m) =>
            m.organizationId === branch.organizationId &&
            (m.branchId === null || m.branchId === target),
        );
      }

      if (prefix === 'counter') {
        if (auth.actorType !== 'user' || !auth.user) return false;
        if (auth.user.platformRole === ROLES.PLATFORM_SUPER_ADMIN) return true;
        const counter = await prisma.counter.findUnique({
          where: { id: target },
          select: { organizationId: true, branchId: true },
        });
        if (!counter) return false;
        return auth.user.memberships.some(
          (m) =>
            m.organizationId === counter.organizationId &&
            (m.branchId === null || m.branchId === counter.branchId),
        );
      }

      return false;
    },
  };
}

export interface SocketGateway extends RealtimeEmitter {
  readonly io: SocketIOServer;
  close(): Promise<void>;
}

export function createSocketGateway(
  httpServer: HttpServer,
  options: {
    authResolver?: AuthContextResolver;
    roomAuthorizer?: RoomAuthorizer;
  } = {},
): SocketGateway {
  const env = getEnv();
  const authResolver = options.authResolver ?? createPrismaAuthContextResolver();
  const roomAuthorizer = options.roomAuthorizer ?? createPrismaRoomAuthorizer();

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin(origin, callback) {
        if (!origin || isAllowedOrigin(origin, env)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed'));
      },
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers.cookie);
      const userCookie = cookies[SESSION_COOKIE_NAME];
      const guestCookie = cookies[GUEST_COOKIE_NAME];

      let auth: AuthContext | null = null;
      if (userCookie) {
        const res = await authResolver.resolveUserSession(sha256Hex(userCookie));
        auth = res.auth;
      } else if (guestCookie) {
        const res = await authResolver.resolveGuestSession(sha256Hex(guestCookie));
        auth = res.auth;
      }

      socket.data.auth = auth;
      next();
    } catch (err) {
      logger.warn({ err }, 'Socket handshake auth error');
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket: Socket) => {
    socket.on(
      'subscribe',
      async (
        payload: { room?: string } | string,
        ack?: (res: { ok: boolean; room?: string; error?: string }) => void,
      ) => {
        const room = typeof payload === 'string' ? payload : payload?.room;
        if (typeof room !== 'string' || room.length === 0) {
          ack?.({ ok: false, error: 'INVALID_ROOM' });
          return;
        }

        try {
          const auth = (socket.data.auth as AuthContext | null | undefined) ?? null;
          const allowed = await roomAuthorizer.canSubscribe(auth, room);
          if (!allowed) {
            ack?.({ ok: false, room, error: 'FORBIDDEN' });
            return;
          }
          await socket.join(room);
          ack?.({ ok: true, room });
        } catch (err) {
          logger.warn({ err, room }, 'Socket subscribe authorization failed');
          ack?.({ ok: false, room, error: 'AUTHORIZATION_FAILED' });
        }
      },
    );

    socket.on('unsubscribe', async (payload: { room?: string } | string) => {
      const room = typeof payload === 'string' ? payload : payload?.room;
      if (typeof room === 'string' && room.length > 0) {
        await socket.leave(room);
      }
    });
  });

  return {
    io,
    emitToRoom(room: string, eventType: string, envelope: RealtimeEventEnvelope) {
      io.to(room).emit(eventType, envelope);
      io.to(room).emit('queueflow:event', envelope);
    },
    async close() {
      await new Promise<void>((resolve) => {
        io.close(() => resolve());
      });
    },
  };
}
