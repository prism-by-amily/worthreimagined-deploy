// Next can use the bind address (0.0.0.0) in request.url. The browser's Host
// header identifies the origin it actually contacted. Do not trust forwarded
// host headers or accept WORTH_APP_URL as a blanket CSRF exception.
export function sameRequestOrigin(request: Request): boolean {
  const origin = request.headers.get("origin"), host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.origin === origin && parsed.host === host.toLowerCase()
      && parsed.protocol === new URL(request.url).protocol;
  } catch { return false; }
}
