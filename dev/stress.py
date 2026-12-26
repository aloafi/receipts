"""ضغط: 4000 فاتورة على 3 سنوات و40 جهة. يقيس سرعة الفتح وتبديل الفترات، ويفحص سهولة الوصول."""
import datetime as D, json, random, sys, time, urllib.request
from playwright.sync_api import sync_playwright
def rpc(f, b): return json.loads(urllib.request.urlopen(urllib.request.Request(f'http://localhost:54321/rest/v1/rpc/{f}', json.dumps(b).encode(), {'content-type': 'application/json'})).read() or 'null')
N = int(sys.argv[2]) if len(sys.argv) > 2 else 4000
t = rpc('rcpt_setup', {'p_code': 'dev-setup-code', 'p_password': 'test-pass-1'})['token']; r = random.Random(3); T = D.date(2026, 12, 26)
f = rpc('rcpt_file_new', {'p_token': t, 'p_name': 'x', 'p_mime': 'image/png', 'p_size': 1, 'p_sha': 'x', 'p_note': ''})
V = [f'جهة {i}' for i in range(40)]; C = ['مواصلات', 'وقود', 'أكل وضيافة', 'سكن وفنادق', 'طيران', 'مشتريات ومكتب', 'صيانة']
rpc('rcpt_file_done', {'p_token': t, 'p_id': f['id'], 'p_items': [{'title': f'فاتورة {i}', 'vendor': r.choice(V), 'category': r.choice(C), 'amount': round(r.lognormvariate(4, .9), 2), 'spent_on': str(T - D.timedelta(int(r.random() * 1095))), 'receipt_no': str(i)} for i in range(N)]})
OUT = sys.argv[1]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); c = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, timezone_id='Asia/Riyadh')
    c.add_cookies([{'name': 'rcpt', 'value': t, 'url': 'http://localhost:3101'}]); g = c.new_page(); errs = []; g.on('pageerror', lambda e: errs.append(str(e)))
    cdp = c.new_cdp_session(g); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    s = time.time(); g.goto('http://localhost:3101/'); g.locator('.total').wait_for(); print(f'فتح: {time.time()-s:.2f} ث (معالج أبطأ 4 مرات)')
    for n in ('الكل', 'هذه السنة', 'هذا الشهر', 'آخر 3 أشهر'):
        ms = g.evaluate("""n=>new Promise(r=>{document.querySelector('.when button').click();requestAnimationFrame(()=>{const b=[...document.querySelectorAll('.presets button')].find(x=>x.textContent===n),t=performance.now();b.click();requestAnimationFrame(()=>requestAnimationFrame(()=>r(performance.now()-t)))})})""", n); print(f'  {n}: {ms:.0f} م.ث')
    g.locator('.when button').first.click(); g.locator('.presets').get_by_role('button', name='الكل').click(); g.wait_for_timeout(900); g.screenshot(path=OUT + '/s-all.png', full_page=True)
    s = time.time(); g.locator('.tabs button').nth(2).click(); g.locator('.month').first.wait_for(); print(f'القائمة: {time.time()-s:.2f} ث')
    s = time.time(); g.locator('.search input').fill('جهة 7'); g.wait_for_timeout(50); print(f'البحث: {time.time()-s:.2f} ث')
    cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1})
    for th in ('light', 'dark'):
     g.evaluate("t=>{localStorage.setItem('theme',t);document.documentElement.dataset.theme=t}", th)
     for i, n in enumerate(('الملخص', 'رفع', 'الفواتير', 'الإعدادات')):
        g.locator('.tabs button').nth(i).click(); g.wait_for_timeout(600); g.screenshot(path=f'{OUT}/s-{th}-{i}.png'); g.add_script_tag(path='node_modules/axe-core/axe.min.js')
        for v in g.evaluate("axe.run({runOnly:['wcag2a','wcag2aa','wcag21aa']}).then(r=>r.violations.map(v=>[v.id,v.impact,v.nodes.length,v.nodes.slice(0,3).map(n=>n.target.join(' ')+' '+(n.any[0]?.data?.contrastRatio??'')).join(' | ')]))"): print('AXE', th, n, v)
    print('errors', errs)
