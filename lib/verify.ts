import type { Item } from './types';

/** دليل من الملف نفسه، بدون ذكاء اصطناعي: رمز الفاتورة الضريبية أو النص المكتوب داخل PDF */
export type Evidence = { qr: { seller: string; total: number; vat: number; at: string } | null; numbers: Set<number> };

/** رمز هيئة الزكاة: Base64 فيه حقول متتالية (رقم الحقل، الطول، القيمة) */
export function parseZatca(text: string): Evidence['qr'] {
  try {
    const b = Uint8Array.from(atob(text.trim()), (c) => c.charCodeAt(0)), f: Record<number, string> = {}, d = new TextDecoder();
    for (let i = 0; i + 2 <= b.length; ) {
      const tag = b[i], len = b[i + 1];
      if (tag > 9 || i + 2 + len > b.length) break;
      if (tag >= 1 && tag <= 5) f[tag] = d.decode(b.subarray(i + 2, i + 2 + len));
      i += 2 + len;
    }
    const total = Number(f[4]), vat = Number(f[5]);
    return f[1] && f[4] && Number.isFinite(total) && total > 0 && Number.isFinite(vat) && vat >= 0 && vat < total ? { seller: f[1], total, vat, at: f[3] ?? '' } : null;
  } catch { return null; }
}

/** كل الأرقام المكتوبة في النص، بالأرقام العربية والإنجليزية */
export function numbersIn(text: string): Set<number> {
  const t = text.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/٫/g, '.').replace(/٬/g, ','), out = new Set<number>();
  for (const m of t.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const s = m[0].replace(/,+$/, '');
    out.add(Number(s.replace(/,/g, '')));
    if (/^\d+,\d{2}$/.test(s)) out.add(Number(s.replace(',', '.')));
  }
  return out;
}

const same = (a: number, b: number) => Math.abs(a - b) < 0.011;

export function judge(i: Item, e: Evidence, alone: boolean): { verified: 'qr' | 'text' | null; vat: number | null; review: string | null } {
  const none = { verified: null, vat: null, review: null };
  if (i.amount === null) return none;
  const amount = i.amount, inText = [...e.numbers].some((n) => same(n, Math.abs(amount)));
  if (e.qr && alone) {
    if (same(e.qr.total, amount)) return { verified: 'qr', vat: e.qr.vat, review: null };
    return { ...none, review: `رمز الفاتورة يقول ${e.qr.total} ريال، والمقروء ${amount}` };
  }
  if (inText) return { ...none, verified: 'text' };
  return e.numbers.size >= 3 ? { ...none, review: `المبلغ ${amount} مو موجود في نص الملف` } : none;
}

async function scan(c: HTMLCanvasElement): Promise<Evidence['qr']> {
  const { default: jsQR } = await import('jsqr');
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
  const r = jsQR(d.data, d.width, d.height, { inversionAttempts: 'dontInvert' });
  return r ? parseZatca(r.data) : null;
}

async function open(data: ArrayBuffer) {
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdf.GlobalWorkerOptions.workerSrc ||= new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
  return pdf.getDocument({ data: data.slice(0) }).promise;
}

export async function drawPdf(data: ArrayBuffer, width: number): Promise<string> {
  const doc = await open(data);
  try {
    const p = await doc.getPage(1), v = p.getViewport({ scale: 1 }), c = document.createElement('canvas'), view = p.getViewport({ scale: width / v.width });
    c.width = view.width; c.height = view.height;
    await p.render({ canvas: c, viewport: view }).promise;
    return c.toDataURL('image/jpeg', 0.85);
  } finally { doc.loadingTask.destroy(); }
}

export async function evidence(file: Blob, mime: string): Promise<Evidence> {
  const e: Evidence = { qr: null, numbers: new Set() };
  try {
    if (mime === 'application/pdf') {
      const doc = await open(await file.arrayBuffer());
      try {
        for (let n = 1; n <= Math.min(doc.numPages, 5); n++) {
          const p = await doc.getPage(n), t = await p.getTextContent(), s = t.items.map((x) => ('str' in x ? x.str : ''));
          for (const x of [s.join(' '), s.join('')]) for (const v of numbersIn(x)) e.numbers.add(v);
          if (e.qr) continue;
          const v = p.getViewport({ scale: 1 });
          for (const w of [1100, 1900]) {
            const c = document.createElement('canvas'), view = p.getViewport({ scale: w / v.width });
            c.width = view.width; c.height = view.height;
            await p.render({ canvas: c, viewport: view }).promise;
            e.qr = await scan(c);
            c.width = c.height = 0;
            if (e.qr) break;
          }
        }
      } finally { doc.loadingTask.destroy(); }
    } else {
      const b = await createImageBitmap(file, { imageOrientation: 'from-image' });
      for (const side of [1000, 1800]) {
        const s = Math.min(1, side / Math.max(b.width, b.height)), c = document.createElement('canvas');
        c.width = Math.round(b.width * s); c.height = Math.round(b.height * s);
        c.getContext('2d', { willReadFrequently: true })!.drawImage(b, 0, 0, c.width, c.height);
        e.qr = await scan(c);
        c.width = c.height = 0;
        if (e.qr || s === 1) break;
      }
      b.close();
    }
  } catch (x) { console.warn('verify', x); }
  return e;
}
