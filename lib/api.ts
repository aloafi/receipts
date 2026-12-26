export class NoSession extends Error {}

export async function api<T = Record<string, unknown>>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(`/api/${path}`, {
    method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, cache: 'no-store',
  });
  if (r.status === 401) throw new NoSession();
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
