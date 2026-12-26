/** Origin for copyable MCP connection examples on server-rendered pages. */
export function pageOrigin(headers: Pick<Headers, 'get'>): string {
  const host = (headers.get('x-forwarded-host') ?? headers.get('host') ?? 'localhost:3000').split(',')[0].trim();
  const forwarded = headers.get('x-forwarded-proto')?.split(',')[0].trim();
  const loopback = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
  const scheme = forwarded === 'http' || forwarded === 'https' ? forwarded : loopback ? 'http' : 'https';
  return `${scheme}://${host}`;
}
