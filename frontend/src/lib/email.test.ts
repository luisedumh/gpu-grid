import { describe, expect, it } from 'vitest';
import { looksLikeEmail } from './email.ts';

describe('looksLikeEmail', () => {
  it.each(['ana@example.com', 'a.b-c@mail.ull.es', 'x@y.z'])('accepts %s', (email) => {
    expect(looksLikeEmail(email)).toBe(true);
  });

  it.each([
    '',
    'ana',
    'ana@',
    '@example.com',
    'ana@example',
    'ana@.com',
    'ana@example.',
    'a b@c.d',
    'a@b@c.d',
  ])('rejects "%s"', (email) => {
    expect(looksLikeEmail(email)).toBe(false);
  });

  it('answers at once even for very long inputs', () => {
    const start = performance.now();
    looksLikeEmail(`${'a'.repeat(50_000)}@${'b.'.repeat(50_000)}`);
    expect(performance.now() - start).toBeLessThan(100);
  });
});
