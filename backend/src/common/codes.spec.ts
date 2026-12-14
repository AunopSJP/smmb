import { describe, expect, it } from 'vitest';
import { newRecoveryCode, normalizeRecoveryCode } from './codes.js';

describe('admin recovery codes (A6)', () => {
  it('prints 4 groups of 5 and normalizes back to 20 characters', () => {
    const code = newRecoveryCode();
    expect(code).toMatch(/^[A-Z2-9]{5}(-[A-Z2-9]{5}){3}$/);
    expect(normalizeRecoveryCode(code)).toHaveLength(20);
    expect(normalizeRecoveryCode(code.toLowerCase().replace(/-/g, ' '))).toBe(normalizeRecoveryCode(code));
  });

  it('never generates the same code twice in a row', () => {
    expect(newRecoveryCode()).not.toBe(newRecoveryCode());
  });
});
