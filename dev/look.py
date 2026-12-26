"""صور للشاشات ببيانات تشبه الاستخدام الفعلي: 125 مشوار أوبر من 11 أغسطس. جوال وكمبيوتر، فاتح وداكن، مع فحص سهولة الوصول."""
import datetime as D, json, random, sys, urllib.request
from playwright.sync_api import sync_playwright
def rpc(f, b): return json.loads(urllib.request.urlopen(urllib.request.Request(f'http://localhost:54321/rest/v1/rpc/{f}', json.dumps(b).encode(), {'content-type': 'application/json'})).read() or 'null')
OUT = sys.argv[1]; r = random.Random(5); A, Z = D.date(2026, 8, 11), D.date(2026, 12, 25)
t = rpc('rcpt_setup', {'p_code': 'dev-setup-code', 'p_password': 'test-pass-1'})['token']; f = rpc('rcpt_file_new', {'p_token': t, 'p_name': 'x', 'p_mime': 'image/png', 'p_size': 1, 'p_sha': 'x', 'p_note': ''})
work = [A + D.timedelta(i) for i in range((Z - A).days + 1) if (A + D.timedelta(i)).weekday() not in (4, 5)]
rpc('rcpt_file_done', {'p_token': t, 'p_id': f['id'], 'p_items': [{'title': 'فاتورة أوبر', 'vendor': 'أوبر', 'category': 'مواصلات', 'amount': round(r.uniform(16, 44), 2), 'spent_on': str(d), 'receipt_no': f'{d}{k}'} for d in sorted(r.sample(work, 60)) for k in range(r.choice([1, 2, 2, 2, 2, 3]))]})
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); errs = []
    for dev, kw in (('p', dict(viewport={'width': 360, 'height': 740}, device_scale_factor=2, is_mobile=True, has_touch=True)), ('m', dict(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)), ('s', dict(viewport={'width': 320, 'height': 640}, device_scale_factor=2, is_mobile=True, has_touch=True)), ('d', dict(viewport={'width': 1360, 'height': 860}))):
        for th in ('light', 'dark') if dev in 'md' else ('light',):
            c = b.new_context(timezone_id='Asia/Riyadh', color_scheme=th, **kw); c.add_cookies([{'name': 'rcpt', 'value': t, 'url': 'http://localhost:3101'}]); g = c.new_page(); g.on('pageerror', lambda e: errs.append(str(e))); g.goto('http://localhost:3101/'); g.locator('.total').wait_for()
            for n, name in (('look', 'النظرة'), ('study', 'التحليل'), ('decide', 'القرار'), ('year', 'السنة'), ('stmts', 'الكشوف')):
                g.locator('.views').get_by_role('button', name=name).click(); g.evaluate('scrollTo(0,0)'); g.wait_for_timeout(800)
                g.screenshot(path=f'{OUT}/k-{dev}-{th}-{n}.png', full_page=True)
                w = g.evaluate('document.documentElement.scrollWidth') - kw['viewport']['width']; assert w <= 0, (dev, n, 'تمرير جانبي', w)
                g.add_script_tag(path='node_modules/axe-core/axe.min.js')
                for v in g.evaluate("axe.run({runOnly:['wcag2a','wcag2aa','wcag21aa']}).then(r=>r.violations.map(v=>[v.id,v.nodes.length,v.nodes.slice(0,3).map(n=>n.target.join(' ')+' '+(n.any[0]?.data?.contrastRatio??'')).join(' | ')]))"): print('AXE', dev, th, n, v)
            for n, i in (('up', 1), ('list', 2), ('set', 3)):
                g.locator('.tabs button').nth(i).click(); g.wait_for_timeout(400); g.screenshot(path=f'{OUT}/k-{dev}-{th}-{n}.png'); w = g.evaluate('document.documentElement.scrollWidth') - kw['viewport']['width']; assert w <= 0, (dev, n, 'تمرير جانبي', w)
            c.close()
    c = b.new_context(timezone_id='Asia/Riyadh', viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True); c.add_cookies([{'name': 'rcpt', 'value': t, 'url': 'http://localhost:3101'}]); g = c.new_page(); g.goto('http://localhost:3101/'); g.get_by_text('أقل من المعتاد').wait_for(); g.screenshot(path=f'{OUT}/k-gap-0.png'); g.get_by_role('button', name='شوفها').first.click(); g.wait_for_timeout(300); n = g.locator('.gaps li').count(); g.screenshot(path=f'{OUT}/k-gap-1.png'); g.locator('.gaps button').first.click(); g.wait_for_timeout(500); assert g.locator('.gaps li').count() == n - 1; g.get_by_role('button', name='كلها كاملة').click(); g.get_by_text('كل أيامك كاملة').wait_for(); g.reload(); g.locator('.total').wait_for(); assert g.get_by_text('أقل من المعتاد').count() == 0; print('ok الأيام الناقصة', n)
    print('errors', errs)
