import { workbook } from './excel';
import { counted, inside, type Range } from './stats';
import type { Item } from './types';

const EXT: Record<string, string> = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' };
const safe = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

export function save(b: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

/** كل ملفات الفترة بأسماء واضحة (تاريخ، اسم، مبلغ) ومعها كشف Excel */
export async function exportZip(items: Item[], r: Range, today: string, step: (pct: number) => void, full?: object) {
  const { Zip, ZipPassThrough } = await import('fflate');
  // النسخة الاحتياطية تاخذ كل شي، حتى الفواتير الناقصة، ومعها البيانات كاملة
  const list = (full ? items : items.filter(counted).filter((i) => inside(i, r))).filter((i) => i.file_id), files = new Map<string, Item[]>();
  for (const i of list) files.set(i.file_id!, [...(files.get(i.file_id!) ?? []), i]);
  const parts: Uint8Array<ArrayBuffer>[] = [], used = new Set<string>();
  const zip = new Zip((e, d) => { if (e) throw e; parts.push(d as Uint8Array<ArrayBuffer>); });
  const add = (name: string, data: Uint8Array) => { const f = new ZipPassThrough(name); zip.add(f); f.push(data, true); };
  add('كشف الفواتير.xlsx', new Uint8Array(await (await workbook(items, r, today)).arrayBuffer()));
  if (full) add('البيانات.json', new TextEncoder().encode(JSON.stringify(full, null, 1)));
  const todo = [...files].sort((a, b) => (a[1][0].spent_on ?? '').localeCompare(b[1][0].spent_on ?? ''));
  let done = 0, missing = 0;
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let x; (x = todo.shift()); ) {
      const [id, l] = x;
      try {
        const res = await fetch(`/api/files/${id}`);
        if (!res.ok) throw new Error();
        const b = await res.blob(), base = safe(`${l[0].spent_on ?? 'بدون تاريخ'} ${l[0].title} ${l.length > 1 ? `${l.length} فواتير` : l[0].amount ?? ''}`), ext = EXT[b.type] ?? 'jpg';
        let name = `${base}.${ext}`;
        for (let n = 2; used.has(name); n++) name = `${base} (${n}).${ext}`;
        used.add(name);
        add(name, new Uint8Array(await b.arrayBuffer()));
      } catch { missing++; }
      step(Math.floor((++done / files.size) * 100));
    }
  }));
  zip.end();
  save(new Blob(parts, { type: 'application/zip' }), `${full ? 'نسخة احتياطية' : 'فواتير'} ${today}.zip`);
  return { files: files.size - missing, missing };
}
