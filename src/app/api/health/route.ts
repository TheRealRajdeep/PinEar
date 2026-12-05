// Liveness check for Docker healthchecks and uptime monitors.
// It only says "the server process is up"; it does not check Postgres or Redis.
export function GET() {
  return Response.json({ ok: true });
}
