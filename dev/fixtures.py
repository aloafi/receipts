"""فواتير تجريبية واقعية: 110 مشوار أوبر PDF (نصفها برمز ضريبي) و12 صورة منوعة. كل ملف يحمل الجواب الصحيح داخله للمقارنة."""
import base64, datetime as D, io, json, os, random, struct, sys
import segno
from PIL import Image, ImageDraw
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

def zatca(total, vat, when):
    f = [(1, 'Uber Saudi Arabia'), (2, '300000000000003'), (3, f'{when}T09:30:00Z'), (4, f'{total:.2f}'), (5, f'{vat:.2f}')]
    return base64.b64encode(b''.join(bytes([t, len(v.encode())]) + v.encode() for t, v in f)).decode()

def make(out, today=D.date(2026, 12, 26), seed=7):
    os.makedirs(out, exist_ok=True)
    r = random.Random(seed); files = []; truth = []
    days = [today - D.timedelta(k) for k in range(1, 138)]
    work = [d for d in days if d.weekday() not in (4, 5)]; rest = [d for d in days if d.weekday() in (4, 5)]
    pool = [r.choice([d for d in work if d.month != 11] * 3 + [d for d in work if d.month == 11]) for _ in range(103)] + r.sample(rest, 7)
    for n, d in enumerate(pool):
        a = round(min(54, max(8.8, r.gauss(29.5, 8))), 2) if n != 5 else 77.10
        vat = round(a * 15 / 115, 2); tag = ''
        p = f'{out}/uber{n:03}.pdf'; b = io.BytesIO(); c = canvas.Canvas(b, pagesize=A4)
        c.setSubject('@@' + json.dumps(['أوبر', 'مواصلات', a, str(d), tag, vat if n % 2 else None]).encode().hex() + '@@')
        c.setFont('Helvetica-Bold', 20); c.drawString(60, 780, 'Tax Invoice'); c.setFont('Helvetica', 12)
        shown = a if n != 9 else a + 10
        for k, t in enumerate([f'Invoice number UBR-{n:05}', f'Date {d}', f'Fare {shown - vat:.2f}', f'VAT 15% {vat:.2f}', f'Total SAR {shown:.2f}']): c.drawString(60, 740 - 24 * k, t)
        if n % 2 == 0:
            q = io.BytesIO(); segno.make(zatca(a if n != 8 else a + 5, vat, d), error='m').save(q, kind='png', scale=6, border=4); q.seek(0)
            c.drawImage(ImageReader(q), 400, 640, 130, 130)
        c.save(); open(p, 'wb').write(b.getvalue()); files.append(p); truth.append((a, str(d)))
    more = [('مكتبة جرير', 'مشتريات ومكتب', 412.0, ''), ('هنقرستيشن', 'أكل وضيافة', 96.5, ''), ('الدريس', 'وقود', 120.0, ''), ('STC', 'اتصالات وإنترنت', 230.0, ''), ('STC', 'اتصالات وإنترنت', 230.0, ''), ('STC', 'اتصالات وإنترنت', 230.0, ''),
            ('هيلتون', 'سكن وفنادق', 180.0, 'usd'), ('كريم', 'مواصلات', 41.0, 'blur'), ('x', 'أخرى', 1, 'none'), ('كريم', 'مواصلات', 52.0, 'two'), ('مصرف الراجحي', 'سحب نقدي', 500.0, ''), ('كريم', 'مواصلات', 27.5, '')]
    for n, (v, c, a, tag) in enumerate(more):
        d = today - D.timedelta(3 + 9 * n) if v != 'STC' else D.date(2026, 7 + n, 3)
        im = Image.new('RGB', (900, 1300), (252, 252, 250 - n)); ImageDraw.Draw(im).text((60, 80), f'{a}', fill=0)
        if n < 2:
            q = io.BytesIO(); segno.make(zatca(a, round(a * 15 / 115, 2), d), error='m').save(q, kind='png', scale=7, border=4); q.seek(0); im.paste(Image.open(q).convert('RGB'), (150, 500))
        p = f'{out}/img{n:02}.jpg'; im.save(p, quality=88)
        open(p, 'ab').write(('@@' + json.dumps([v, c, a, str(d), tag, None]).encode().hex() + '@@').encode()); files.append(p)
    return files, truth
if __name__ == '__main__': print(len(make(sys.argv[1])[0]))
