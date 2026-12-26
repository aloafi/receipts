import json, os, re, shutil, sys, time, zipfile
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.dirname(__file__)); import fixtures
OUT = sys.argv[1]; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
files, truth = fixtures.make(OUT + '/files'); uber, imgs = files[:110], files[110:]
errs = []; A = 'http://localhost:3100'; B = 'http://localhost:3101'
digits = lambda s: re.sub(r'[^\d.%]', '', s)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True, is_mobile=True, locale='ar-SA', timezone_id='Asia/Riyadh')
    c.grant_permissions(['clipboard-read', 'clipboard-write'])
    g = c.new_page(); g.on('pageerror', lambda e: errs.append(str(e))); g.on('console', lambda m: errs.append(m.text) if m.type in ('error',) and '401' not in m.text else None)
    shot = lambda n, pg=None, **k: (pg or g).screenshot(path=f'{OUT}/{n}.png', **k)
    data = lambda: g.evaluate("fetch('/api/data').then(r=>r.json())")
    def full(n):  # الشريط السفلي ثابت، نخفيه للصورة الكاملة فقط
        g.add_style_tag(content='.tabs{visibility:hidden}'); shot(n, full_page=True); g.evaluate("[...document.querySelectorAll('style')].at(-1).remove()")
    def nav(n): g.locator('.tabs button').nth(n).click(); g.wait_for_timeout(250)
    ok = lambda w, x='': print('ok ', w, x)
    def part(n, pg=None): (pg or g).locator('.views').get_by_role('button', name=n).click(); (pg or g).wait_for_timeout(500)
    g.goto(A + '/#setup=dev-setup-code'); g.locator('input[type=password]').nth(0).fill('test-pass-1'); g.locator('input[type=password]').nth(1).fill('test-pass-1'); g.get_by_role('button', name='ابدأ').click()
    expect(g.get_by_text('هنا يطلع ملخص الصرف')).to_be_visible()
    # بدون مفتاح: تنحفظ وتنتظر، وبعد المفتاح تنقرأ لحالها ثم نطابقها
    nav(1); g.get_by_test_id('files').set_input_files(uber[:10]); g.get_by_role('button', name='ارفع 10 فواتير').click(); expect(g.get_by_role('button', name='حط مفتاح')).to_be_visible(timeout=30000); expect(g.locator('.percent')).to_contain_text('0%')
    g.goto(B); nav(1); expect(g.get_by_text('خلصنا', exact=True)).to_be_visible(timeout=30000); nav(0)
    expect(g.get_by_text('طابقنا 10 ملف')).to_be_visible(timeout=60000); ok('مطابقة القديم', g.locator('.notice.info').inner_text().replace('\n', ' '))
    v = {round(i['amount'], 2): i['verified'] for i in data()['items']}; assert v[round(truth[8][0], 2)] is None and v[round(truth[9][0], 2)] is None, v; assert v[round(truth[0][0], 2)] == 'qr' and v[round(truth[1][0], 2)] == 'text'
    g.locator('.notice.info button').click()
    # الباقي دفعة وحدة
    nav(1); g.get_by_test_id('files').set_input_files(uber); g.get_by_role('button', name=re.compile('ارفع 110')).click(); t = time.time(); seen = []
    while time.time() - t < 120:
        x = digits(g.locator('.percent b').inner_text()) if g.locator('.percent').count() else ''
        if x and (not seen or seen[-1] != x): seen.append(x)
        if x == '100%': break
        g.wait_for_timeout(70)
    n = [int(x[:-1]) for x in seen]; assert n == sorted(n) and n[-1] == 100; ok('النسبة', f'{len(n)} خطوة في {time.time()-t:.0f} ثانية')
    for _ in range(100):
        d = data()['items']
        if sum(1 for i in d if i['checked_at']) == 110: break
        g.wait_for_timeout(500)
    st = {k: sum(1 for i in d if i['verified'] == k) for k in ('qr', 'text', None)}; ok('المطابقة', st); assert st == {'qr': 54, 'text': 54, None: 2}, st
    assert sorted((round(i['amount'], 2), i['spent_on']) for i in d) == sorted((round(a, 2), s) for a, s in truth); ok('كل المبالغ والتواريخ مثل الملفات')
    g.evaluate("document.documentElement.dataset.theme='dark'"); nav(0); g.wait_for_timeout(300); full('22-dark'); nav(1); shot('23-dark-up'); nav(0); g.evaluate("delete document.documentElement.dataset.theme")
    nav(0); shot('01-uber'); full('02-uber-full'); g.get_by_role('button', name='الكل', exact=True).click(); g.wait_for_timeout(800); full('03-uber-all')
    assert digits(g.locator('.total').inner_text()) == str(round(sum(a for a, _ in truth))); ok('المجموع', g.locator('.total').inner_text())
    # طول كل عمود لازم يطابق رقمه، في كل الرسوم
    def bars(q, val):
        for h, x in g.evaluate("([q,v])=>{const l=[...document.querySelectorAll(q)].map(b=>[v==='b2'?b.querySelector('u').getBoundingClientRect().width:b.querySelector('i').getBoundingClientRect().height,parseFloat((v==='b2'?b.querySelector('b').textContent:v==='aria'?b.getAttribute('aria-label').split(': ')[1].split(' ')[0]:b.querySelector('b').textContent).replace(/[^0-9.]/g,''))]),m=l.reduce((a,b)=>b[1]>a[1]?b:a);return l.map(b=>[b[0]/m[0],b[1]/m[1]])}", [q, val]): assert x >= 0 and abs(h - x) < .03, (q, h, x)
    bars('.hero-bars button', 'b'); part('التحليل'); full('24-study-all'); bars('.chart.wide .col', 'aria'); g.get_by_role('button', name='هذا الشهر', exact=True).click(); g.wait_for_timeout(700); bars('.chart.wide .col', 'aria'); full('25-study'); part('النظرة'); g.get_by_role('button', name='الكل', exact=True).click(); g.wait_for_timeout(700); ok('أطوال الأعمدة تطابق الأرقام')
    # تراجع الخلاصة
    if g.locator('.brief .link').count(): g.locator('.brief .link').first.click(); g.wait_for_timeout(300); shot('04-peek'); g.keyboard.press('Escape')
    # التنقل بين الأشهر بالأسهم
    g.get_by_role('button', name='هذا الشهر', exact=True).click(); g.wait_for_timeout(800); seenm = []
    for _ in range(4): seenm.append((g.locator('.hero-when p').inner_text(), digits(g.locator('.total').inner_text()))); g.get_by_role('button', name='الشهر السابق').click(); g.wait_for_timeout(750)
    names = {'ديسمبر': '2026-12', 'نوفمبر': '2026-11', 'أكتوبر': '2026-10', 'سبتمبر': '2026-09'}
    assert [n.split()[0] for n, _ in seenm] == list(names) and all(abs(int(t) - sum(a for a, d in truth if d.startswith(names[n.split()[0]]))) <= 1 for n, t in seenm), seenm; ok('التنقل بين الأشهر', seenm); assert g.get_by_role('button', name='الشهر السابق').is_disabled(); shot('26-august'); g.get_by_role('button', name='هذا الشهر', exact=True).click()
    # الميزانية بضغطة، ومن قسم القرار
    g.locator('.offer').click(); expect(g.locator('.budget')).to_be_visible(); ok('ميزانية بضغطة', data()['account']['budget']); part('القرار'); bars('.versus-budget li', 'b2'); shot('27-budget'); full('28-decide')
    # المقارنة وماذا لو
    q = g.locator('.versus select'); want = {k: sum(a for a, d in truth if d.startswith(k)) for k in ('2026-10', '2026-09')}; q.nth(0).select_option('2026-10'); q.nth(1).select_option('2026-09'); r0 = g.locator('.decide table tbody tr').first.inner_text(); assert str(round(want['2026-10'])) in r0 and str(round(want['2026-09'])) in r0, (r0, want); ok('مقارنة شهرين', r0.replace('\t', ' '))
    g.locator('.slider input').nth(0).fill('-20'); base = sum(a for a, d in truth if d[:7] in ('2026-09', '2026-10', '2026-11')) / 3; y = int(digits(g.locator('.outcome .good b').inner_text())); assert abs(y - base * .2 * 12) < 2, (y, base); ok('ماذا لو', f'{y} ريال توفير بالسنة'); g.locator('.decisions').scroll_into_view_if_needed(); g.wait_for_timeout(200); shot('18-decide'); part('النظرة')
    # العرض
    g.evaluate('scrollTo(0,0)'); g.get_by_role('button', name='هذا الشهر', exact=True).click(); g.get_by_role('button', name='عرض', exact=True).click(); k = g.locator('.s-steps button').count()
    for z in range(k): g.wait_for_timeout(420); shot(f'19-show-{z}'); g.keyboard.press('ArrowLeft')
    assert g.evaluate("document.querySelector('.present').scrollWidth-innerWidth") <= 0; g.keyboard.press('Escape'); expect(g.locator('.present')).to_have_count(0); g.get_by_role('button', name='الكل', exact=True).click(); ok('وضع العرض', f'{k} شرائح')
    # الميزانية
    nav(3); g.locator('input[aria-label^="الميزانية"]').fill('٩٠٠'); g.locator('.inline button').first.click(); expect(g.get_by_text('انحفظت الميزانية')).to_be_visible(); g.locator('input[aria-label="اسم الشركة"]').fill('شركة التجربة'); g.locator('.inline button').nth(1).click(); g.wait_for_timeout(400); shot('05-settings')
    nav(0); g.get_by_role('button', name='هذا الشهر', exact=True).click(); g.wait_for_timeout(800); expect(g.locator('.budget')).to_be_visible(); shot('06-budget')
    box = g.locator('.hero .pace-plot').bounding_box(); g.mouse.move(box['x'] + box['width'] * .6, box['y'] + 60); ok('قراءة المسار', g.locator('.hero .pace figcaption').inner_text().replace('\n', ' ')); g.mouse.move(5, 5)
    # اسأل
    g.get_by_role('button', name='أي شهر كان الأعلى؟').click(); expect(g.locator('.reply')).to_be_visible(timeout=15000); g.locator('.ask').scroll_into_view_if_needed(); shot('07-ask')
    g.locator('.ask input').fill('كم فاتورة فوق 50 ريال؟'); g.locator('.ask form button').click(); expect(g.locator('.big')).to_be_visible(); want = sum(1 for a, _ in truth if a >= 50); assert str(want) in g.locator('.reply .from').inner_text() or want <= 2; ok('سؤال العدد', g.locator('.big').inner_text())
    g.locator('.ask input').fill('كيف الطقس'); g.locator('.ask form button').click(); expect(g.get_by_text('ما نقدر نجاوبه')).to_be_visible()
    # منوعات
    nav(1); g.evaluate("(() => { const o = window.createImageBitmap.bind(window); let n = 0; window.createImageBitmap = (...a) => (n++ % 2 ? o(...a) : Promise.reject(new Error('heic'))); })()"); g.get_by_test_id('files').set_input_files(imgs); g.locator('.upload input[placeholder=اختياري]').fill('مول الرياض'); g.wait_for_timeout(200); shot('50-up-project'); g.get_by_role('button', name=re.compile('ارفع 12')).click(); expect(g.get_by_text('خلصنا', exact=True)).to_be_visible(timeout=60000); g.wait_for_timeout(2500); shot('08-progress')
    nav(0); g.get_by_role('button', name='الكل', exact=True).click(); g.wait_for_timeout(800); full('09-mixed-all'); assert g.evaluate('document.documentElement.scrollWidth-innerWidth') == 0
    for w in (320, 360, 768, 1024): g.set_viewport_size({'width': w, 'height': 800}); g.wait_for_timeout(150); o = g.evaluate('document.documentElement.scrollWidth-innerWidth'); assert o <= 0, (w, o)
    ok('بدون تمدد جانبي على كل المقاسات'); g.set_viewport_size({'width': 390, 'height': 844})
    # تصدير
    g.get_by_role('button', name='تصدير').click(); g.wait_for_timeout(300); shot('10-export')
    with g.expect_download() as dl: g.get_by_role('button', name=re.compile('ملف Excel')).click()
    dl.value.save_as(OUT + '/x.xlsx')
    with g.expect_download(timeout=90000) as dl: g.get_by_role('button', name=re.compile('أصول الفواتير ZIP')).click()
    dl.value.save_as(OUT + '/x.zip'); z = zipfile.ZipFile(OUT + '/x.zip'); assert z.testzip() is None; ok('ZIP', (len(z.namelist()), z.namelist()[1:3]))
    with g.expect_download(timeout=120000) as dl: g.get_by_role('button', name=re.compile('PDF واحد')).click()
    dl.value.save_as(OUT + '/all.pdf'); expect(g.get_by_text('انحفظ الملف')).to_be_visible(); os.system(f'pdfinfo {OUT}/all.pdf | grep -E "Pages|size"; cd {OUT} && pdftoppm -r 50 -png -f 1 -l 6 all.pdf al && pdftoppm -r 50 -png -f 60 -l 61 all.pdf am'); ok('PDF واحد', os.path.getsize(OUT + '/all.pdf') // 1024)
    g.get_by_role('button', name=re.compile('ملخص نصي')).click(); txt = g.locator('.msg').input_value(); print(txt); shot('11-text'); g.keyboard.press('Escape')
    # القائمة: تعديل جماعي
    nav(2); g.get_by_role('button', name='هذا الشهر', exact=True).click(); shot('12-list'); g.get_by_role('button', name='تحديد').click(); g.get_by_role('button', name='حدد الكل').first.click(); g.wait_for_timeout(200); shot('13-select'); g.locator('.bulk').get_by_role('button', name='الاسم').click(); g.get_by_placeholder('مثال: مشاوير العملاء').fill('مشاوير العملاء'); g.locator('.stack button').click(); expect(g.locator('.bulk')).to_have_count(0)
    k = sum(1 for i in data()['items'] if i['title'] == 'مشاوير العملاء'); ok('تعديل جماعي', k); assert k > 5
    before = len(data()['items']); g.get_by_role('button', name='تحديد').click(); g.locator('.month [role=checkbox]').nth(0).click(); g.locator('.month [role=checkbox]').nth(1).click(); g.locator('.bulk').get_by_role('button', name='حذف').click(); g.get_by_role('button', name='احذف فاتورتين').click(); expect(g.locator('.bulk')).to_have_count(0); assert len(data()['items']) == before - 2; snap = sorted((i['id'], i['amount'], i['spent_on'], i['title'], i['verified']) for i in data()['items']); shot('40-toast'); g.get_by_role('button', name='تراجع').click(); expect(g.locator('.toast')).to_have_count(0); assert len(data()['items']) == before; ok('حذف جماعي وتراجع')
    g.locator('.month .row').first.click(); g.get_by_role('button', name='حذف', exact=True).click(); expect(g.locator('.sheet')).to_have_count(0); assert len(data()['items']) == before - 1; nav(3); g.get_by_role('button', name=re.compile('سلة المحذوفات')).click(); expect(g.locator('.trash li').first).to_be_visible(); g.wait_for_timeout(300); shot('41-trash'); g.get_by_role('button', name='رجّعها').click(); expect(g.get_by_text('السلة فاضية')).to_be_visible(); assert len(data()['items']) == before; g.keyboard.press('Escape'); ok('سلة المحذوفات'); nav(2)
    g.locator('.month .row').first.click(); expect(g.locator('.shot img')).to_be_visible(timeout=15000); g.wait_for_timeout(300); shot('14-sheet'); one = g.locator('.walk span').inner_text(); g.get_by_role('button', name='الفاتورة التالية').click(); expect(g.locator('.walk span')).not_to_have_text(one); g.get_by_role('button', name='الفاتورة السابقة').click(); expect(g.locator('.walk span')).to_have_text(one); g.locator('.sheet input[inputmode=decimal]').first.fill('٧٥٫٥'); g.get_by_role('button', name='حفظ', exact=True).click(); expect(g.locator('.sheet')).to_have_count(0); i = [i for i in data()['items'] if i['amount'] == 75.5]; assert i and i[0]['verified'] is None; ok('تعديل المبلغ يلغي المطابقة'); nav(3); g.get_by_role('button', name=re.compile('سجل التغييرات')).click(); expect(g.locator('.log').first).to_contain_text('75.5'); g.wait_for_timeout(300); shot('42-log'); g.keyboard.press('Escape'); ok('السجل')
    # نسخة احتياطية
    with g.expect_download(timeout=60000) as dl: g.get_by_role('button', name='نزّل النسخة').click()
    z = zipfile.ZipFile(dl.value.path()); N = z.namelist(); J = json.loads(z.read('البيانات.json')); assert len(J['items']) == len(data()['items']) and 'token' not in json.dumps(J['statements']) and 'share' not in J['account'] and len(N) >= 118, len(N); expect(g.get_by_text('آخر نسخة')).to_be_visible(); ok('نسخة احتياطية', len(N))
    # المشاريع
    assert sum(i['project'] == 'مول الرياض' for i in data()['items']) >= 10, [i['project'] for i in data()['items']]
    nav(2); g.get_by_role('button', name='تحديد').click(); [g.locator('.month [role=checkbox]').nth(k).click() for k in range(5)]; g.locator('.bulk').get_by_role('button', name='المشروع').click(); g.wait_for_timeout(300); shot('51-bulk-project'); g.locator('.sheet input').fill('فرع جدة'); g.locator('.sheet .btn.main').click(); expect(g.locator('.bulk')).to_have_count(0); assert sum(i['project'] == 'فرع جدة' for i in data()['items']) == 5
    nav(0); g.evaluate('scrollTo(0,0)'); part('القرار'); g.get_by_role('button', name='تعديل فرع جدة').click(); g.locator('.sheet input').first.fill('100'); g.locator('.sheet input').nth(1).fill('فرع جدة الجديد'); g.locator('.sheet .btn.main').click(); expect(g.locator('.projects')).to_contain_text('فرع جدة الجديد'); expect(g.locator('.projects')).to_contain_text('ميزانيت'); shot('52-projects', g, full_page=True)
    g.locator('.projects .who').first.click(); expect(g.locator('.active-filters')).to_be_visible(); g.wait_for_timeout(700); shot('53-one-project'); g.locator('.active-filters button').click(); g.get_by_role('button', name='هذا الشهر', exact=True).click(); expect(g.get_by_role('group', name='التفصيل حسب')).to_contain_text('المشروع'); ok('المشاريع')
    g.evaluate('scrollTo(0,0)'); part('السنة'); expect(g.locator('.quarter')).to_have_count(4); g.wait_for_timeout(500); shot('54-year', g, full_page=True); g.locator('.quarter button:not(:disabled)').first.click(); expect(g.locator('.hero-when')).to_contain_text('2026'); ok('السنة'); part('النظرة'); g.get_by_role('button', name='رتّب النظرة').click(); g.get_by_role('button', name='نزّل الخلاصة').click(); g.locator('.arrange .off', has_text='تقويم الصرف').locator('input').click(); g.locator('.arrange li', has_text='أعلى الفواتير').locator('input').click(); g.wait_for_timeout(300); shot('55-arrange'); g.locator('.sheet .btn.main').click(); expect(g.locator('.sheet')).to_have_count(0); g.reload(); expect(g.locator('.desk .block').nth(0)).to_contain_text('تفصيل الصرف'); expect(g.locator('.desk')).to_contain_text('تقويم الصرف'); expect(g.locator('.desk')).not_to_contain_text('أعلى الفواتير'); g.get_by_role('button', name='رتّب النظرة').click(); g.get_by_role('button', name='الترتيب الأصلي').click(); g.locator('.sheet .btn.main').click(); expect(g.locator('.sheet')).to_have_count(0); ok('ترتيب النظرة')
    # الكشف الشهري والاعتماد
    nav(0); g.evaluate('scrollTo(0,0)'); part('الكشوف'); shot('30-stmts'); g.locator('.stmts button').nth(1).click(); shot('31-send'); g.locator('.sheet textarea').fill('كشف نوفمبر للمراجعة'); g.locator('.check input').check(); g.get_by_role('button', name='جهّز الكشف').click(); expect(g.locator('.copy')).to_be_visible(); g.wait_for_timeout(300); shot('32-sent'); lk = g.locator('.copy').input_value(); g.keyboard.press('Escape'); expect(g.locator('.chip.wait').first).to_contain_text('ما انفتح')
    cm = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='ar-SA', timezone_id='Asia/Riyadh'); q = cm.new_page(); q.on('pageerror', lambda e: errs.append('stmt ' + str(e))); q.goto(lk); q.wait_for_timeout(2200); shot('33-stmt', q, full_page=True)
    q.locator('.rows .row').first.click(); expect(q.locator('.original')).to_be_visible(timeout=15000); shot('34-original', q); q.locator('.sheet textarea').fill('وش كان هذا المشوار؟'); q.get_by_role('button', name='حفظ الملاحظة').click(); q.locator('.rows .row').nth(1).click(); q.locator('.sheet textarea').fill('المبلغ عالي، تأكد منه'); q.get_by_role('button', name='حفظ الملاحظة').click(); q.reload(); expect(q.locator('.rows .row em')).to_have_count(2); q.wait_for_timeout(300); shot('43-marked', q)
    q.get_by_role('button', name='إرجاع مع ملاحظتين').click(); q.wait_for_timeout(300); shot('44-back', q); q.locator('.sheet form button').click(); expect(q.get_by_text('اكتب اسمك')).to_be_visible(); q.locator('.sheet input').fill('أبو محمد'); q.locator('.sheet textarea').fill('وش فاتورة STC؟'); q.locator('.sheet form button').click(); expect(q.locator('.stamp.returned')).to_be_visible()
    g.reload(); expect(g.locator('.tabs button').nth(0).locator('b')).to_have_text('1'); part('الكشوف'); g.locator('.stmts button').nth(1).click(); expect(g.get_by_text('وش فاتورة STC؟')).to_be_visible(); g.locator('.asks input').first.fill('زيارة عميل في جدة'); g.locator('.asks .link').nth(1).click(); expect(g.locator('.sheet').last).to_contain_text('المبلغ عالي'); g.locator('.sheet').last.locator('.two input').first.fill('19.5'); g.locator('.sheet').last.get_by_role('button', name='حفظ').click(); expect(g.locator('.asks')).to_contain_text('صارت 19.5'); g.wait_for_timeout(300); shot('35-returned'); g.get_by_role('button', name='جهّز الرد').click(); g.wait_for_timeout(200); shot('45-reply'); g.get_by_role('button', name='جهّز الكشف').click(); expect(g.locator('.copy')).to_be_visible(); lk2 = g.locator('.copy').input_value(); assert lk2 != lk; g.keyboard.press('Escape')
    q.goto(lk); expect(q.get_by_text('الكشف غير متاح')).to_be_visible(); q.goto(lk2); expect(q.locator('.followup')).to_contain_text('زيارة عميل في جدة'); expect(q.locator('.followup')).to_contain_text('إلى 19.5'); shot('46-followup', q, full_page=True); q.get_by_role('button', name='اعتماد الكشف').click(); q.locator('.sheet input').fill('أبو محمد'); shot('36-approve', q); q.locator('.sheet form button').click(); expect(q.locator('.stamp.approved')).to_be_visible(); q.wait_for_timeout(500); shot('37-approved', q); q.add_script_tag(path='node_modules/axe-core/axe.min.js')
    for th in ('light', 'dark'): q.evaluate("t=>document.documentElement.dataset.theme=t", th); q.wait_for_timeout(200); bad = q.evaluate("axe.run({runOnly:['wcag2a','wcag2aa']}).then(r=>r.violations.map(v=>v.id+' '+v.nodes[0].target))"); assert not bad, (th, bad)
    shot('39-stmt-dark', q); q.evaluate('delete document.documentElement.dataset.theme'); q.pdf(path=OUT + '/stmt.pdf', prefer_css_page_size=True)
    tok = lk2.rsplit('/', 1)[1]; fid = [i['file_id'] for i in data()['items'] if i['spent_on'].startswith('2026-12')][0]; assert cm.request.get(f'{B}/api/s/{tok}/file/{fid}').status == 404 and cm.request.get(f'{B}/api/files/{fid}').status == 401 and cm.request.post(B + '/api/statements', data={'action': 'stop'}).status == 401
    g.reload(); part('الكشوف'); expect(g.locator('.chip.ok')).to_contain_text('أبو محمد'); shot('38-ok'); ok('الكشف: إرسال، إرجاع، نسخة جديدة، اعتماد'); part('النظرة')
    # المدير
    nav(3); g.get_by_role('button', name='سوّ رابط').click(); link = g.locator('.copy').input_value()
    c2 = b.new_context(viewport={'width': 1360, 'height': 900}, locale='ar-SA', timezone_id='Asia/Riyadh'); m = c2.new_page(); m.on('pageerror', lambda e: errs.append('mgr ' + str(e))); m.goto(link); m.wait_for_timeout(700); shot('15-manager', m); shot('16-manager-full', m, full_page=True)
    m.get_by_role('button', name='الكل', exact=True).click(); m.wait_for_timeout(800); part('التحليل', m); shot('17-manager-all', m, full_page=True); part('القرار', m); shot('29-manager-decide', m, full_page=True); part('النظرة', m); assert m.locator('.ask').count() == 0
    assert c2.request.get(B + '/api/data').status == 401 and c2.request.post(B + '/api/ask', data={'q': 'x'}).status == 401 and c2.request.post(B + '/api/items/bulk', data={'ids': []}).status == 401
    m.get_by_role('button', name='عرض', exact=True).click(); m.wait_for_timeout(500); shot('20-show-wide', m); m.keyboard.press('ArrowLeft'); m.keyboard.press('ArrowLeft'); m.wait_for_timeout(500); bars_ok = m.evaluate("(()=>{const l=[...document.querySelectorAll('.s-bars > div')].map(b=>[b.querySelector('i').getBoundingClientRect().height,+b.querySelector('b').textContent.replace(/[^0-9.]/g,'')]),t=l.reduce((a,b)=>b[1]>a[1]?b:a);return l.length>1&&t[0]>150&&l.every(b=>Math.abs(b[0]/t[0]-b[1]/t[1])<.03)})()"); assert bars_ok; shot('21-show-wide', m); m.keyboard.press('Escape'); m.wait_for_timeout(400)
    m.evaluate("dispatchEvent(new Event('beforeprint'))"); m.wait_for_timeout(300); m.pdf(path=OUT + '/report.pdf', prefer_css_page_size=True, print_background=True); m.evaluate('window.print = () => {}'); part('السنة', m); m.get_by_role('button', name='تقرير السنة').click(); m.wait_for_timeout(400); m.pdf(path=OUT + '/year.pdf', prefer_css_page_size=True, print_background=True); ok('التقرير')
    for port, name in [(3102, 'رفض المفتاح'), (3103, 'شغّال'), (3104, 'شغّال')]: g.goto(f'http://localhost:{port}/#settings'); g.get_by_role('button', name='جرّب المفتاح').click(); expect(g.locator('#ai .hint')).to_contain_text(name)
    for port in (3103, 3104): g.goto(f'http://localhost:{port}/'); g.locator('.ask input').fill('كم صرفنا على أوبر'); g.locator('.ask form button').click(); expect(g.locator('.big')).to_be_visible(timeout=15000)
    ok('Claude و OpenAI يفهمون السؤال'); print('errors', errs); assert not errs
