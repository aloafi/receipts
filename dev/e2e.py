import os, re, sys, json, time
from playwright.sync_api import sync_playwright, expect
from PIL import Image, ImageDraw
B='http://localhost:3100'; OUT=sys.argv[1]; F=OUT+'/files'; os.makedirs(F,exist_ok=True)
for i in range(118):
    im=Image.new('RGB',(900 if i%3 else 3000,1400 if i%3 else 4000),(255-i,250,250)); ImageDraw.Draw(im).text((50,50),f'receipt {i}',fill=0); im.save(f'{F}/r{i}.jpg')
Image.open(f'{F}/r1.jpg').save(f'{F}/p1.pdf'); Image.open(f'{F}/r2.jpg').save(f'{F}/p2.pdf')
open(f'{F}/x.txt','w').write('no')
files=[f'{F}/r{i}.jpg' for i in range(118)]+[f'{F}/p1.pdf',f'{F}/p2.pdf',f'{F}/x.txt']
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True,is_mobile=True,locale='ar-SA',timezone_id='Asia/Riyadh')
    g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:errs.append(m.text) if m.type=='error' and '401' not in m.text else None)
    shot=lambda n,**k:g.screenshot(path=f'{OUT}/{n}.png',**k)
    g.goto(B); expect(g.get_by_text('افتح الموقع من رابط التفعيل')).to_be_visible()
    g.goto('about:blank'); g.goto(B+'/#setup=dev-setup-code'); 
    g.locator('input[type=password]').nth(0).fill('test-pass-1'); g.locator('input[type=password]').nth(1).fill('test-pass-1'); shot('01-setup')
    g.get_by_role('button',name='ابدأ').click(); expect(g.get_by_text('هنا يطلع ملخص الصرف')).to_be_visible(); shot('02-empty')
    # upload before key: must hold
    g.locator('.tabs .up').click(); shot('03-upload'); g.get_by_test_id('files').set_input_files(files[:1]); g.get_by_role('button',name='ارفع فاتورة واحدة').click()
    expect(g.get_by_role('button',name='حط مفتاح الذكاء الاصطناعي')).to_be_visible(timeout=15000); expect(g.locator('.percent')).to_contain_text('0%'); shot('04-hold')
    g.get_by_role('button',name='حط مفتاح الذكاء الاصطناعي').click()
    expect(g.locator('.steps')).to_be_visible(); shot('05-nokey')
    g.get_by_role('button',name='تأكد إنه وصل').click(); expect(g.get_by_text('ما وصل المفتاح للحين')).to_be_visible()
    for port,name in [(3102,'رفض المفتاح'),(3103,'شغّال'),(3104,'شغّال'),(3101,'شغّال')]:
        B=f'http://localhost:{port}'; g.goto(B+'/#settings'); g.get_by_role('button',name='جرّب المفتاح').click(); expect(g.locator('#ai .hint')).to_contain_text(name)
    shot('05-settings',full_page=True)
    g.locator('.settings input[aria-label="اسم الشركة"]').fill('شركة التجربة'); g.locator('.inline button').click(); expect(g.get_by_text('انحفظ',exact=True)).to_be_visible()
    g.locator('.tabs .up').click(); g.get_by_test_id('files').set_input_files(files); expect(g.get_by_text('1 من الملفات مو صور')).to_be_visible()
    g.wait_for_timeout(1500); g.locator('.picks input').nth(3).fill('مشوار مطار الرياض'); shot('06-picks')
    t=time.time(); g.get_by_role('button',name='ارفع 120 فاتورة').click(); seen=[]
    for k in range(400):
        v=g.locator('.percent b').inner_text() if g.locator('.percent').count() else ''
        if v and (not seen or seen[-1]!=v): seen.append(v)
        if v.strip('%\u2068\u2069').isdigit() and int(v.strip('%\u2068\u2069'))>=40 and not os.path.exists(OUT+'/07.ok'): shot('07-progress'); open(OUT+'/07.ok','w').close(); print('title',g.title(),'| nav',g.locator('.tabs .up b').inner_text())
        if v=='100%': break
        g.wait_for_timeout(60)
    nums=[int(x[:-1]) for x in seen]; print('percent steps',len(nums),nums[:4],nums[-3:]); assert nums==sorted(nums) and nums[-1]==100
    expect(g.get_by_text('خلصنا',exact=True)).to_be_visible(timeout=90000); print('120 files in',round(time.time()-t,1)); shot('08-done')
    print(g.locator('.printing .lines').inner_text()[:300].replace('\n',' '))
    g.locator('.tabs button').nth(0).click(); g.wait_for_timeout(300); shot('09-home'); shot('10-home-full',full_page=True)
    g.get_by_role('button',name='الكل',exact=True).click(); g.wait_for_timeout(200); shot('11-all-full',full_page=True)
    d=g.evaluate("fetch('/api/data').then(r=>r.json())"); its=d['items']; print('items',len(its),'files',[ (f['status'],f['error']) for f in d['files']])
    tot=round(sum(i['amount'] or 0 for i in its if i['spent_on']),2); print('db total',tot,'ui',g.locator('.total b').inner_text()); assert format(round(tot),',') in g.locator('.total b').inner_text()
    assert sum(i['title']=='مشوار مطار الرياض' for i in its)==1; assert 'Mock' not in json.dumps(d)
    ov=g.evaluate("document.documentElement.scrollWidth-innerWidth"); print('overflow',ov)
    g.locator('.tabs button').nth(2).click(); g.wait_for_timeout(300); shot('12-list')
    g.locator('.review .row').first.click(); g.wait_for_timeout(700); shot('13-sheet')
    g.locator('.sheet input[inputmode=decimal]').fill('٧٥٫٥'); g.get_by_role('button',name='حفظ',exact=True).click(); expect(g.locator('.sheet')).to_have_count(0)
    n=g.evaluate("fetch('/api/data').then(r=>r.json())"); assert any(i['amount']==75.5 for i in n['items'])
    # delete
    g.locator('.month .row').first.click(); g.get_by_role('button',name='حذف',exact=True).click(); g.get_by_role('button',name='تأكيد الحذف').click(); expect(g.locator('.sheet')).to_have_count(0)
    n2=g.evaluate("fetch('/api/data').then(r=>r.json())"); assert len(n2['items'])==len(n['items'])-1
    # duplicates on re-upload, reload keeps session
    g.reload(); expect(g.locator('h1')).to_be_visible(); g.locator('.tabs .up').click(); g.get_by_test_id('files').set_input_files(files[20:23]); g.get_by_role('button',name='ارفع 3 فواتير').click()
    expect(g.get_by_text('خلصنا',exact=True)).to_be_visible(timeout=30000); print('re-upload:',g.locator('.printing .lines').inner_text().replace('\n',' '))
    # manager
    g.locator('.tabs button').nth(3).click(); g.get_by_role('button',name='سوّ رابط').click(); link=g.locator('.copy').input_value()
    c2=b.new_context(viewport={'width':1360,'height':900},locale='ar-SA',timezone_id='Asia/Riyadh'); m=c2.new_page(); m.on('pageerror',lambda e:errs.append('mgr '+str(e))); m.goto(link); m.wait_for_timeout(500); m.get_by_role('button',name='الكل',exact=True).click(); m.wait_for_timeout(200); m.screenshot(path=f'{OUT}/14-manager.png',full_page=True)
    r=c2.request.get(B+'/api/data'); assert r.status==401; fid=[i['file_id'] for i in n2['items'] if i.get('file_id')][0]; assert c2.request.get(f'{B}/api/files/{fid}').status==401; assert c.request.get(f'{B}/api/files/{fid}').status==200
    m.pdf(path=f'{OUT}/report.pdf',prefer_css_page_size=True)
    # desktop owner
    g.set_viewport_size({'width':1360,'height':900}); g.locator('.tabs button').nth(0).click(); g.get_by_role('button',name='هذه السنة').click(); g.wait_for_timeout(300); shot('15-desktop')
    with g.expect_download() as dl: g.get_by_role('button',name='Excel').click()
    dl.value.save_as(OUT+'/x.xlsx'); print(dl.value.suggested_filename)
    g.set_viewport_size({'width':390,'height':844}); g.locator('.tabs button').nth(3).click(); g.get_by_role('button',name='أوقف الرابط').click(); expect(g.get_by_role('button',name='سوّ رابط')).to_be_visible(); m.reload(); expect(m.get_by_text('الرابط غير فعّال')).to_be_visible()
    g.get_by_role('button',name='تسجيل خروج').click(); expect(g.get_by_role('button',name='دخول')).to_be_visible(); g.locator('input[type=password]').fill('nope-nope'); g.get_by_role('button',name='دخول').click(); expect(g.get_by_text('كلمة المرور غلط')).to_be_visible(); g.locator('input[type=password]').fill('test-pass-1'); g.get_by_role('button',name='دخول').click(); expect(g.locator('.total')).to_be_visible()
    print('errors',errs)
