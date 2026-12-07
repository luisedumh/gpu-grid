import { describe, expect, it } from 'vitest';
import { secureCookiesFrom } from '../../src/config.js';

describe('secureCookiesFrom', () => {
  it('uses secure cookies in production by default', () => {
    expect(secureCookiesFrom({ NODE_ENV: 'production' })).toBe(true);
    expect(secureCookiesFrom({ NODE_ENV: 'development' })).toBe(false);
    expect(secureCookiesFrom({})).toBe(false);
  });

  it('lets a deployment over plain HTTP turn them off', () => {
    expect(secureCookiesFrom({ NODE_ENV: 'production', SECURE_COOKIES: 'false' })).toBe(false);
    expect(secureCookiesFrom({ NODE_ENV: 'production', SECURE_COOKIES: '0' })).toBe(false);
  });

  it('lets them be turned on outside production', () => {
    expect(secureCookiesFrom({ SECURE_COOKIES: 'true' })).toBe(true);
    expect(secureCookiesFrom({ SECURE_COOKIES: ' TRUE ' })).toBe(true);
  });
});
