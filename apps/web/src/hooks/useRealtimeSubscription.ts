import type { RealtimeConnectionState, RealtimeEventEnvelope } from '@queueflow/shared-types';
import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';

export interface RealtimeTracker {
  shouldProcessEvent(envelope: RealtimeEventEnvelope): boolean;
  reset(): void;
}

/**
 * Deduplicates by eventId and drops stale entityVersion updates for the same aggregate.
 */
export function createRealtimeEventTracker(maxSeenIds = 500): RealtimeTracker {
  const seenIds = new Set<string>();
  const seenOrder: string[] = [];
  const latestVersionByAggregate = new Map<string, number>();

  return {
    shouldProcessEvent(envelope: RealtimeEventEnvelope): boolean {
      if (seenIds.has(envelope.eventId)) {
        return false;
      }

      seenIds.add(envelope.eventId);
      seenOrder.push(envelope.eventId);
      if (seenOrder.length > maxSeenIds) {
        const evicted = seenOrder.shift();
        if (evicted) seenIds.delete(evicted);
      }

      const aggregateKey = `${envelope.aggregateType}:${envelope.aggregateId}`;
      const previousVersion = latestVersionByAggregate.get(aggregateKey) ?? 0;
      if (envelope.entityVersion < previousVersion) {
        return false;
      }
      latestVersionByAggregate.set(aggregateKey, envelope.entityVersion);
      return true;
    },

    reset() {
      seenIds.clear();
      seenOrder.length = 0;
      latestVersionByAggregate.clear();
    },
  };
}

export function computePollingBackoffMs(attempt: number): number {
  const base = Math.min(30_000, 2_000 * 2 ** Math.min(attempt, 4));
  const jitter = Math.floor(Math.random() * 1_000);
  return base + jitter;
}

export interface UseRealtimeSubscriptionOptions {
  rooms: string[];
  enabled?: boolean;
  onEvent: (envelope: RealtimeEventEnvelope) => void;
  onSnapshotRecovery: () => Promise<void> | void;
}

export function useRealtimeSubscription(options: UseRealtimeSubscriptionOptions): {
  connectionState: RealtimeConnectionState;
  lastUpdatedAt: Date | null;
} {
  const [connectionState, setConnectionState] = useState<RealtimeConnectionState>('reconnecting');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const trackerRef = useRef<RealtimeTracker>(createRealtimeEventTracker());
  const onEventRef = useRef(options.onEvent);
  const onRecoveryRef = useRef(options.onSnapshotRecovery);

  useEffect(() => {
    onEventRef.current = options.onEvent;
    onRecoveryRef.current = options.onSnapshotRecovery;
  }, [options.onEvent, options.onSnapshotRecovery]);

  const roomsKey = options.rooms.join('|');
  const enabled = options.enabled ?? true;

  useEffect(() => {
    if (!enabled || options.rooms.length === 0) {
      return;
    }

    const socketUrl = (import.meta.env.VITE_SOCKET_URL || window.location.origin).replace(
      /\/+$/,
      '',
    );
    const socket: Socket = io(socketUrl, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1_000,
      reconnectionDelayMax: 15_000,
    });

    let pollingTimer: ReturnType<typeof setTimeout> | null = null;
    let pollAttempt = 0;
    let disposed = false;

    const clearPolling = () => {
      if (pollingTimer) {
        clearTimeout(pollingTimer);
        pollingTimer = null;
      }
      pollAttempt = 0;
    };

    const schedulePollingFallback = () => {
      if (disposed || pollingTimer) return;
      const delay = computePollingBackoffMs(pollAttempt);
      pollAttempt += 1;
      pollingTimer = setTimeout(async () => {
        pollingTimer = null;
        if (disposed) return;
        try {
          await onRecoveryRef.current();
          setLastUpdatedAt(new Date());
        } finally {
          if (!socket.connected) {
            schedulePollingFallback();
          }
        }
      }, delay);
    };

    const syncRoomsAndSnapshot = async () => {
      for (const room of options.rooms) {
        socket.emit('subscribe', { room });
      }
      await onRecoveryRef.current();
      if (!disposed) {
        setLastUpdatedAt(new Date());
      }
    };

    socket.on('connect', () => {
      clearPolling();
      setConnectionState('connected');
      void syncRoomsAndSnapshot();
    });

    socket.on('disconnect', () => {
      setConnectionState('reconnecting');
      schedulePollingFallback();
    });

    socket.on('connect_error', () => {
      setConnectionState('offline');
      schedulePollingFallback();
    });

    socket.on('queueflow:event', (envelope: RealtimeEventEnvelope) => {
      if (!trackerRef.current.shouldProcessEvent(envelope)) {
        return;
      }
      setLastUpdatedAt(new Date());
      onEventRef.current(envelope);
    });

    return () => {
      disposed = true;
      clearPolling();
      socket.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, roomsKey]);

  return { connectionState, lastUpdatedAt };
}
