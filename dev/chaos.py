"""استقرار: ربع الطلبات تفشل عمداً، والصفحة تتحدث بنص الشغل. ولا فاتورة تضيع أو تتكرر."""
import os, random, re, sys
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.dirname(__file__)); import fixtures
files, truth = fixtures.make('/tmp/chaos'); files, truth = files[:70], truth[:70]; r = random.Random(5); hit = {}
def flaky(rate):
    def h(route):
        k = route.request.method + ' ' + route.request.url.split('?')[0].rsplit('/', 1)[-1][:5]
        if r.random() < rate:
            hit['مقطوع'] = hit.get('مقطوع', 0) + 1
            return route.abort() if r.random() < .6 else route.fulfill(status=500, body='{"error":"server"}')
        route.continue_()
    return h
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); c = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, timezone_id='Asia/Riyadh'); g = c.new_page(); errs = []; g.on('pageerror', lambda e: errs.append(str(e))); g.on('dialog', lambda d: d.accept())
    g.goto('http://localhost:3101/#setup=dev-setup-code'); g.locator('input[type=password]').nth(0).fill('test-pass-1'); g.locator('input[type=password]').nth(1).fill('test-pass-1'); g.get_by_role('button', name='ابدأ').click(); expect(g.get_by_text('هنا يطلع')).to_be_visible()
    c.route('**/api/files**', flaky(.25)); c.route('**/storage/v1/**', flaky(.25)); c.route('**/api/items', flaky(.25))
    data = lambda: c.request.get('http://localhost:3101/api/data').json()
    for turn in range(8):
        g.locator('.tabs .up').click(); g.get_by_test_id('files').set_input_files(files); g.locator('.sticky button').click()
        if turn == 0: g.wait_for_timeout(2500); g.reload(); g.wait_for_timeout(2500); continue  # تحديث الصفحة بالنص
        expect(g.locator('.percent strong')).to_contain_text(re.compile('خلصنا|وقفنا'), timeout=120000)
        g.wait_for_timeout(500); d = data(); print(f'  محاولة {turn}: {len(d["items"])} فاتورة، {len(d["files"])} معلقة'); 
        if len(d['items']) == len(truth) and not d['files']: break
        for x in g.get_by_role('button', name='جرّب مرة ثانية').all(): x.click(); g.wait_for_timeout(6000)
    got = sorted((round(i['amount'], 2), i['spent_on']) for i in data()['items']); assert got == sorted((round(a, 2), s) for a, s in truth), (len(got), len(truth))
    c.unroute('**/api/files**'); c.unroute('**/storage/v1/**'); c.unroute('**/api/items')
    # القاعدة نفسها توقف: الصفحة ما تنهار، وترجع لما ترجع
    c.route('**/api/data', lambda x: x.fulfill(status=500, body='{}')); g.evaluate("dispatchEvent(new Event('online'))"); g.wait_for_timeout(600); g.locator('.tabs button').nth(0).click(); expect(g.locator('.total')).to_be_visible(); c.unroute('**/api/data')
    c.set_offline(True); g.wait_for_timeout(300); expect(g.get_by_text('ما فيه اتصال')).to_be_visible(); g.locator('.when button').first.click(); g.locator('.presets').get_by_role('button', name='الكل', exact=True).click(); expect(g.locator('.total')).to_be_visible(); c.set_offline(False); g.wait_for_timeout(500); expect(g.get_by_text('ما فيه اتصال')).to_have_count(0)
    print('ok ولا فاتورة ضاعت أو تكررت', hit, 'errors', errs); assert not errs
