import { LRUCache } from 'lru-cache';
import { logger } from '../../shared/logger.js';

export interface NonCriticalCache {
  get<T extends object>(key: string): T | undefined;
  set<T extends object>(key: string, value: T, ttlMs?: number): void;
  delete(key: string): void;
  clear(): void;
}

/**
 * Bounded in-memory LRU cache strictly for non-critical public metadata and aggregates.
 * Never use for authorization, ticket assignments, session revocation, or mutations.
 * Failures degrade gracefully to PostgreSQL lookups.
 */
export function createNonCriticalCache(options?: {
  maxItems?: number;
  ttlMs?: number;
}): NonCriticalCache {
  const cache = new LRUCache<string, object>({
    max: options?.maxItems ?? 500,
    ttl: options?.ttlMs ?? 300_000,
  });

  return {
    get<T extends object>(key: string): T | undefined {
      try {
        return cache.get(key) as T | undefined;
      } catch (err) {
        logger.warn({ err, key }, 'Non-critical LRU cache read failed; falling back to DB');
        return undefined;
      }
    },
    set<T extends object>(key: string, value: T, ttlMs?: number): void {
      try {
        cache.set(key, value, ttlMs !== undefined ? { ttl: ttlMs } : undefined);
      } catch (err) {
        logger.warn({ err, key }, 'Non-critical LRU cache write failed; ignoring');
      }
    },
    delete(key: string): void {
      try {
        cache.delete(key);
      } catch (err) {
        logger.warn({ err, key }, 'Non-critical LRU cache delete failed; ignoring');
      }
    },
    clear(): void {
      try {
        cache.clear();
      } catch (err) {
        logger.warn({ err }, 'Non-critical LRU cache clear failed; ignoring');
      }
    },
  };
}
