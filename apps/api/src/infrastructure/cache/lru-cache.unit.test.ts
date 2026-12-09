import { describe, expect, it } from 'vitest';
import { createNonCriticalCache } from './lru-cache.js';

describe('createNonCriticalCache', () => {
  it('stores, reads, and deletes bounded objects', () => {
    const cache = createNonCriticalCache({ maxItems: 10, ttlMs: 10_000 });
    cache.set('branch:abc', { name: 'Main Campus' });
    expect(cache.get<{ name: string }>('branch:abc')).toEqual({ name: 'Main Campus' });

    cache.delete('branch:abc');
    expect(cache.get('branch:abc')).toBeUndefined();
  });

  it('evicts least-recently-used entries beyond maxItems', () => {
    const cache = createNonCriticalCache({ maxItems: 2, ttlMs: 10_000 });
    cache.set('k1', { v: 1 });
    cache.set('k2', { v: 2 });
    expect(cache.get('k1')).toEqual({ v: 1 });
    cache.set('k3', { v: 3 });

    expect(cache.get('k2')).toBeUndefined();
    expect(cache.get('k1')).toEqual({ v: 1 });
    expect(cache.get('k3')).toEqual({ v: 3 });
  });
});
