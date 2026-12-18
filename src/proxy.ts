import { auth } from './lib/auth';
import { NextResponse } from 'next/server';
import { isPublicPath } from './lib/routes';

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isPublic = isPublicPath(pathname);
  const isLoggedIn = !!req.auth;
  if (!isPublic && !isLoggedIn) {
    const url = new URL('/login', req.url);
    url.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(url);
  }
  if (isPublic && isLoggedIn && (pathname === '/login' || pathname === '/register')) {
    return NextResponse.redirect(new URL('/', req.url));
  }
  return NextResponse.next();
});

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest|.*\\..*).*)'],
};
