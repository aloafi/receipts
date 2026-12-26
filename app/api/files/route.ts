import { my, route, signUpload } from '@/lib/db';

export const POST = route(async (req: Request) => {
  const b = await req.json();
  const r = await my<{ id?: string; path?: string; error?: string; status?: string }>('rcpt_file_new', {
    p_name: String(b.name ?? ''), p_mime: String(b.mime ?? ''), p_size: Number(b.size) || 0, p_sha: String(b.sha ?? ''), p_note: String(b.note ?? '').trim(), p_project: String(b.project ?? '').trim(),
  });
  if (r.error || !r.path) return r;
  return { id: r.id, url: await signUpload(r.path) };
});
