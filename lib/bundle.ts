import { counted, dateText, fixed2, receiptsWord, sum } from './stats';
import type { Item } from './types';
import { save } from './zip';

const W = 1240, H = 1754, M = 90, ROW = 40, FIRST = 32, NEXT = 36;

/** صفحات الفهرس مرسومة، عشان العربي يطلع صحيح في أي قارئ PDF */
async function index(list: (Item & { amount: number; spent_on: string })[], o: { company: string; label: string }) {
  await Promise.all(['400 20px Almarai', '700 20px Almarai', '400 40px Lalezar'].map((f) => document.fonts.load(f, 'الفواتير 123'))).catch(() => {});
  const pages: string[] = [], total = 1 + Math.max(0, Math.ceil((list.length - FIRST) / NEXT));
  for (let p = 0, at = 0; p < total; p++) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.direction = 'rtl'; x.textBaseline = 'middle';
    const text = (s: string, px: number, py: number, font: string, color = '#14204a', align: CanvasTextAlign = 'right', max?: number) => { x.font = font; x.fillStyle = color; x.textAlign = align; x.fillText(s, px, py, max); };
    let y = M + 20;
    if (!p) {
      text('أصول الفواتير', W - M, y + 10, '400 58px Lalezar'); if (o.company) text(o.company, M, y + 10, '700 26px Almarai', '#14204a', 'left', 500);
      y += 80; text(o.label, W - M, y, '400 26px Almarai', '#55608a'); text(`${fixed2(sum(list))} ريال`, M, y, '700 34px Almarai', '#14204a', 'left');
      y += 46; text(receiptsWord(list.length), W - M, y, '400 26px Almarai', '#55608a'); y += 66;
    }
    const head = (s: string, px: number, a: CanvasTextAlign = 'right') => text(s, px, y, '400 20px Almarai', '#55608a', a);
    head('#', W - M); head('التاريخ', W - M - 70); head('الفاتورة', W - M - 310); head('المبلغ', M, 'left');
    y += 24; x.fillStyle = '#14204a'; x.fillRect(M, y, W - 2 * M, 2); y += ROW / 2 + 4;
    for (const i of list.slice(at, at + (p ? NEXT : FIRST))) {
      text(String(at + 1), W - M, y, '700 21px Almarai'); text(dateText(i.spent_on), W - M - 70, y, '400 21px Almarai');
      text([i.title, i.project, i.vendor && !i.title.includes(i.vendor) ? i.vendor : ''].filter(Boolean).join('، '), W - M - 310, y, '400 21px Almarai', '#14204a', 'right', 520); text(fixed2(i.amount), M, y, '700 21px Almarai', '#14204a', 'left');
      x.fillStyle = '#c6cfe2'; x.fillRect(M, y + ROW / 2, W - 2 * M, 1); y += ROW; at++;
    }
    text('رقم كل فاتورة مكتوب فوق صفحتها.', W - M, H - 60, '400 18px Almarai', '#55608a'); text(`صفحة ${p + 1} من ${total}`, M, H - 60, '400 18px Almarai', '#55608a', 'left');
    pages.push(c.toDataURL('image/jpeg', 0.9)); c.width = c.height = 0;
  }
  return pages;
}

/** ملف PDF واحد: فهرس ثم أصل كل فاتورة، ورقمها مكتوب فوقها. الترقيم نفس ترقيم التقرير */
export async function bundle(items: Item[], o: { company: string; label: string; today: string }, step: (pct: number) => void) {
  const { PDFDocument, rgb, StandardFonts } = await import('pdf-lib'), { drawPdf } = await import('./verify'), { shrinkFor } = await import('./image');
  const list = items.filter(counted).sort((a, b) => a.spent_on.localeCompare(b.spent_on)), out = await PDFDocument.create(), font = await out.embedFont(StandardFonts.HelveticaBold), A4: [number, number] = [595, 842];
  for (const src of await index(list, o)) out.addPage(A4).drawImage(await out.embedJpg(src), { x: 0, y: 0, width: A4[0], height: A4[1] });
  // نجيب الملفات بالتوازي ونضيفها بالترتيب
  const files = [...new Set(list.map((i) => i.file_id).filter((x): x is string => !!x))], got = new Map<string, Promise<Blob | null>>();
  const grab = (id: string) => { if (!got.has(id)) got.set(id, fetch(`/api/files/${id}`).then((r) => (r.ok ? r.blob() : null)).catch(() => null)); return got.get(id)!; };
  let missing = 0;
  for (let k = 0; k < files.length; k++) {
    files.slice(k, k + 5).forEach(grab);
    const b = await grab(files[k]), no = list.flatMap((i, n) => (i.file_id === files[k] ? [n + 1] : [])).join(', ');
    const image = async (jpg: ArrayBuffer | string) => { const im = await out.embedJpg(jpg), s = Math.min((A4[0] - 60) / im.width, (A4[1] - 90) / im.height), p = out.addPage(A4); p.drawImage(im, { x: (A4[0] - im.width * s) / 2, y: (A4[1] - 50 - im.height * s) / 2, width: im.width * s, height: im.height * s }); return [p]; };
    try {
      if (!b) throw new Error();
      let pages;
      if (b.type === 'application/pdf') {
        const data = await b.arrayBuffer();
        try { const src = await PDFDocument.load(data.slice(0), { updateMetadata: false }); pages = await out.copyPages(src, src.getPageIndices()); pages.forEach((p) => out.addPage(p)); }
        catch { pages = await image(await drawPdf(data, 1400)); } // ملف مقفل أو تالف: نرسم صفحته الأولى
      } else pages = await image(await shrinkFor(b));
      for (const p of pages) {
        const w = font.widthOfTextAtSize(no, 13) + 18, { x, y, width, height } = p.getCropBox(), turn = p.getRotation().angle % 360;
        if (turn) continue;
        p.drawRectangle({ x: x + width - w - 12, y: y + height - 34, width: w, height: 22, color: rgb(1, .81, .14) }); p.drawText(no, { x: x + width - w - 3, y: y + height - 28, size: 13, font, color: rgb(.08, .125, .29) });
      }
    } catch { missing++; }
    got.set(files[k], Promise.resolve(null)); // نفضي الذاكرة أول بأول
    step(Math.floor(((k + 1) / files.length) * 95));
  }
  out.setTitle('Receipts');
  save(new Blob([(await out.save()) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), `أصول الفواتير ${o.today}.pdf`);
  step(100);
  return { files: files.length - missing, missing };
}
