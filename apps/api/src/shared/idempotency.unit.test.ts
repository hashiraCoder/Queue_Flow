import { describe, expect, it } from 'vitest';
import { canonicalJsonHash } from './idempotency.js';

describe('idempotency canonicalJsonHash', () => {
  it('produces identical hashes regardless of object key order', () => {
    const h1 = canonicalJsonHash({ b: 2, a: { y: true, x: 'hello' } });
    const h2 = canonicalJsonHash({ a: { x: 'hello', y: true }, b: 2 });
    expect(h1).toBe(h2);
  });

  it('produces distinct hashes for different payloads', () => {
    const h1 = canonicalJsonHash({ queueId: 'q1', notes: 'first' });
    const h2 = canonicalJsonHash({ queueId: 'q1', notes: 'second' });
    expect(h1).not.toBe(h2);
  });
});
