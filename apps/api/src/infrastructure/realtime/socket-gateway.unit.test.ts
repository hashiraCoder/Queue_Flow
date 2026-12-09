import { ERROR_CODES, SOCKET_EVENTS, type RealtimeEventEnvelope } from '@queueflow/shared-types';
import http from 'node:http';
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetEnvCacheForTesting } from '../../config/env.js';
import type { AuthContextResolver } from '../../middleware/auth.js';
import { sha256Hex } from '../../shared/crypto.js';
import { createSocketGateway, type RoomAuthorizer } from './socket-gateway.js';

function createClientTracker() {
  const seenIds = new Set<string>();
  const latestVersion = new Map<string, number>();
  return {
    accept(ev: RealtimeEventEnvelope): boolean {
      if (seenIds.has(ev.eventId)) return false;
      seenIds.add(ev.eventId);
      const key = `${ev.aggregateType}:${ev.aggregateId}`;
      const prev = latestVersion.get(key) ?? 0;
      if (ev.entityVersion < prev) return false;
      latestVersion.set(key, ev.entityVersion);
      return true;
    },
  };
}

describe('Socket.IO Gateway Authorization, Reconnect & Deduplication', () => {
  const ownerGuestToken = 'socket-guest-token-1';
  const foreignGuestToken = 'socket-guest-token-2';
  const ticketId = '11111111-1111-4111-8111-111111111111';

  let httpServer: http.Server;
  let gateway: ReturnType<typeof createSocketGateway>;
  let port: number;

  const mockAuthResolver: AuthContextResolver = {
    async resolveUserSession() {
      return { auth: null };
    },
    async resolveGuestSession(tokenHash) {
      if (tokenHash === sha256Hex(ownerGuestToken)) {
        return {
          auth: {
            actorType: 'guest',
            sessionId: 'guest-owner',
            csrfTokenHash: 'csrf-hash',
            guest: {
              id: 'guest-owner',
              displayLabel: 'Owner Guest',
              expiresAt: new Date(Date.now() + 3600_000),
            },
          },
        };
      }
      if (tokenHash === sha256Hex(foreignGuestToken)) {
        return {
          auth: {
            actorType: 'guest',
            sessionId: 'guest-foreign',
            csrfTokenHash: 'csrf-hash',
            guest: {
              id: 'guest-foreign',
              displayLabel: 'Foreign Guest',
              expiresAt: new Date(Date.now() + 3600_000),
            },
          },
        };
      }
      return { auth: null, failureCode: ERROR_CODES.UNAUTHORIZED as never };
    },
  };

  const mockRoomAuthorizer: RoomAuthorizer = {
    async canSubscribe(auth, room) {
      if (room === 'display:campus-main') return true;
      if (room === `ticket:${ticketId}`) {
        return auth?.guest?.id === 'guest-owner';
      }
      return false;
    },
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.APP_ORIGIN = 'http://localhost:5173';
    process.env.DATABASE_URL = 'postgresql://queueflow:queueflow_dev@localhost:5433/queueflow_test';
    process.env.COOKIE_SECRET = 'test-cookie-secret-minimum-32-characters';
    process.env.CSRF_SECRET = 'test-csrf-secret-minimum-32-characters!!';
    resetEnvCacheForTesting();

    httpServer = http.createServer();
    gateway = createSocketGateway(httpServer, {
      authResolver: mockAuthResolver,
      roomAuthorizer: mockRoomAuthorizer,
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address();
        if (addr && typeof addr === 'object') {
          port = addr.port;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await gateway.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  });

  function connectSocket(cookie?: string): Promise<ClientSocket> {
    return new Promise((resolve, reject) => {
      const client = createClient(`http://127.0.0.1:${port}`, {
        transports: ['websocket'],
        extraHeaders: cookie ? { cookie } : undefined,
      });
      client.on('connect', () => resolve(client));
      client.on('connect_error', reject);
    });
  }

  function subscribeRoom(
    client: ClientSocket,
    room: string,
  ): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      client.emit('subscribe', { room }, (ack: { ok: boolean; error?: string }) => resolve(ack));
    });
  }

  it('authorizes room subscriptions and blocks unauthorized ticket access', async () => {
    const ownerClient = await connectSocket(`qf_guest=${ownerGuestToken}`);
    const foreignClient = await connectSocket(`qf_guest=${foreignGuestToken}`);

    try {
      const ownerDisplay = await subscribeRoom(ownerClient, 'display:campus-main');
      const ownerTicket = await subscribeRoom(ownerClient, `ticket:${ticketId}`);
      const foreignTicket = await subscribeRoom(foreignClient, `ticket:${ticketId}`);

      expect(ownerDisplay.ok).toBe(true);
      expect(ownerTicket.ok).toBe(true);
      expect(foreignTicket.ok).toBe(false);
      expect(foreignTicket.error).toBe('FORBIDDEN');
    } finally {
      ownerClient.disconnect();
      foreignClient.disconnect();
    }
  });

  it('deduplicates duplicate eventIds and rejects stale entityVersion updates', async () => {
    const ownerClient = await connectSocket(`qf_guest=${ownerGuestToken}`);
    const tracker = createClientTracker();
    const accepted: RealtimeEventEnvelope[] = [];

    ownerClient.on('queueflow:event', (ev: RealtimeEventEnvelope) => {
      if (tracker.accept(ev)) {
        accepted.push(ev);
      }
    });

    try {
      await subscribeRoom(ownerClient, `ticket:${ticketId}`);

      const evV2: RealtimeEventEnvelope = {
        eventId: 'evt-2',
        eventType: SOCKET_EVENTS.TICKET_UPDATED,
        aggregateType: 'ticket',
        aggregateId: ticketId,
        entityVersion: 2,
        occurredAt: new Date().toISOString(),
        payload: { status: 'CALLED' },
      };
      const evStaleV1: RealtimeEventEnvelope = {
        eventId: 'evt-1',
        eventType: SOCKET_EVENTS.TICKET_UPDATED,
        aggregateType: 'ticket',
        aggregateId: ticketId,
        entityVersion: 1,
        occurredAt: new Date().toISOString(),
        payload: { status: 'WAITING' },
      };

      gateway.emitToRoom(`ticket:${ticketId}`, SOCKET_EVENTS.TICKET_UPDATED, evV2);
      // Duplicate delivery of evt-2
      gateway.emitToRoom(`ticket:${ticketId}`, SOCKET_EVENTS.TICKET_UPDATED, evV2);
      // Out-of-order stale version 1
      gateway.emitToRoom(`ticket:${ticketId}`, SOCKET_EVENTS.TICKET_UPDATED, evStaleV1);

      await new Promise((r) => setTimeout(r, 100));
      expect(accepted).toHaveLength(1);
      expect(accepted[0]?.eventId).toBe('evt-2');
      expect(accepted[0]?.entityVersion).toBe(2);
    } finally {
      ownerClient.disconnect();
    }
  });
});
