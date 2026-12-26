export const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

const EXT: Record<string, string> = { pdf: 'application/pdf', heic: 'image/heic', heif: 'image/heif', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
export const mimeOf = (f: File) => EXT[f.name.split('.').pop()?.toLowerCase() ?? ''] ?? f.type;
export const accepted = (f: File) => Object.values(EXT).includes(mimeOf(f));

/** سفاري يفتح صور الآيفون (HEIC) بالطريقة الثانية فقط */
export async function decode(f: Blob): Promise<{ src: CanvasImageSource; width: number; height: number; close: () => void }> {
  try { const b = await createImageBitmap(f, { imageOrientation: 'from-image' }); return { src: b, width: b.width, height: b.height, close: () => b.close() }; } catch {
    const url = URL.createObjectURL(f), img = new Image();
    try { img.src = url; await img.decode(); if (!img.naturalWidth) throw new Error('image'); return { src: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) }; } catch (e) { URL.revokeObjectURL(url); throw e; }
  }
}

async function draw(f: Blob, scale: (w: number, h: number) => number, q: number): Promise<Blob | null> {
  const bmp = await decode(f);
  const s = scale(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * s));
  c.height = Math.max(1, Math.round(bmp.height * s));
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(bmp.src, 0, 0, c.width, c.height);
  bmp.close();
  const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
  c.width = c.height = 0;
  return out;
}

/** يصغّر الصورة بحيث تبقى الأرقام واضحة، والرفع يكون سريع حتى لو 100 صورة */
export async function shrink(f: File): Promise<{ blob: Blob; mime: string }> {
  const mime = mimeOf(f);
  if (mime === 'application/pdf') return { blob: f, mime };
  if (f.size < 500_000 && (mime === 'image/jpeg' || mime === 'image/png')) return { blob: f, mime };
  try {
    const b = await draw(f, (w, h) => Math.min(1, Math.sqrt(4e6 / (w * h)), 6000 / Math.max(w, h)), 0.85);
    if (b && b.size > 0 && (b.size < f.size || mime.startsWith('image/hei'))) return { blob: b, mime: 'image/jpeg' };
  } catch { /* المتصفح ما يعرف الصيغة: نرفعها كما هي */ }
  return { blob: f, mime };
}

export async function thumb(f: File): Promise<string | null> {
  if (mimeOf(f) === 'application/pdf') return null;
  try {
    const b = await draw(f, (w, h) => 112 / Math.min(w, h), 0.7);
    return b ? URL.createObjectURL(b) : null;
  } catch { return null; }
}

/** أي صورة إلى JPEG بمقاس يناسب الطباعة */
export async function shrinkFor(f: Blob): Promise<ArrayBuffer> {
  const b = await draw(f, (w, h) => Math.min(1, 1800 / Math.max(w, h)), 0.82);
  if (!b) throw new Error('image');
  return b.arrayBuffer();
}
