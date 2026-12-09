import { describe, expect, it } from 'vitest';
import {
  generateOpaqueToken,
  generateRecoveryCodes,
  hashPassword,
  normalizeRecoveryCode,
  sha256Hex,
  timingSafeEqualHex,
  verifyPassword,
} from './crypto.js';

describe('crypto helpers', () => {
  it('hashes and verifies passwords with Argon2id', async () => {
    const hash = await hashPassword('CorrectHorseBatteryStaple!9');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'CorrectHorseBatteryStaple!9')).toBe(true);
    expect(await verifyPassword(hash, 'WrongPassword')).toBe(false);
  });

  it('generates opaque tokens and performs timing-safe SHA-256 equality', () => {
    const t1 = generateOpaqueToken(32);
    const t2 = generateOpaqueToken(32);
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(40);

    const h1 = sha256Hex(t1);
    const h2 = sha256Hex(t1);
    const h3 = sha256Hex(t2);
    expect(timingSafeEqualHex(h1, h2)).toBe(true);
    expect(timingSafeEqualHex(h1, h3)).toBe(false);
    expect(timingSafeEqualHex('', '')).toBe(false);
  });

  it('generates formatted single-use recovery codes and normalizes input', () => {
    const codes = generateRecoveryCodes(8);
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    for (const code of codes) {
      expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect(normalizeRecoveryCode(code.toLowerCase())).toBe(code.replace(/-/g, ''));
    }
  });
});
