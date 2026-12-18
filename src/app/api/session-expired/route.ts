import { NextResponse } from 'next/server';

// Clears a stale Auth.js cookie (for example after the account was deleted)
// and sends the visitor back to the sign-in page.
export async function GET(req: Request) {
  const res = NextResponse.redirect(new URL('/login', req.url));
  for (const name of [
    'authjs.session-token',
    '__Secure-authjs.session-token',
    'authjs.callback-url',
    '__Secure-authjs.callback-url',
    'authjs.csrf-token',
    '__Secure-authjs.csrf-token',
  ]) {
    res.cookies.set(name, '', { maxAge: 0, path: '/' });
  }
  return res;
}
