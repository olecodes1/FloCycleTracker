export const PUBLIC_PATHS = ['/login', '/register', '/api/auth', '/share'];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));
}
