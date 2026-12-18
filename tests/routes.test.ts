import { describe, it, expect } from 'vitest';
import { isPublicPath } from '../src/lib/routes';

describe('isPublicPath', () => {
  it('allows login, register, auth and share paths', () => {
    expect(isPublicPath('/login')).toBe(true);
    expect(isPublicPath('/register')).toBe(true);
    expect(isPublicPath('/api/auth')).toBe(true);
    expect(isPublicPath('/api/auth/callback/credentials')).toBe(true);
    expect(isPublicPath('/share')).toBe(true);
    expect(isPublicPath('/share/abc123')).toBe(true);
  });

  it('protects app and admin paths', () => {
    expect(isPublicPath('/')).toBe(false);
    expect(isPublicPath('/admin')).toBe(false);
    expect(isPublicPath('/admin/users')).toBe(false);
    expect(isPublicPath('/admin/users/1/logs/new')).toBe(false);
    expect(isPublicPath('/api/export')).toBe(false);
  });

  it('matches whole path segments only', () => {
    expect(isPublicPath('/loginfoo')).toBe(false);
    expect(isPublicPath('/sharex/abc')).toBe(false);
    expect(isPublicPath('/api/authx')).toBe(false);
  });
});
