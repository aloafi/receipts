// ذكاء اصطناعي وهمي للتجربة: يتأكد من شكل الطلب لكل مزوّد ويرد مثل ردّه الحقيقي
import { createServer } from 'node:http';
let n = 0, reads = 0;
createServer(async (req, res) => {
  const ch = []; for await (const c of req) ch.push(c);
  const send = (code, d) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(d)); };
  const u = new URL(req.url, 'http://x').pathname;
  const h = req.headers, key = h['x-goog-api-key'] ?? h['x-api-key'] ?? h.authorization ?? '';
  if (key.includes('bad')) return send(400, { error: { message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } });
  if (u === '/models') return send(200, { models: ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-3-pro'].map((x) => ({ name: `models/${x}` })), data: ['gpt-4o-mini', 'gpt-5.4-mini', 'claude-haiku-5-5', 'google/gemini-3.5-flash', 'gpt-5.4-mini-2026'].map((id) => ({ id })) });
  const b = JSON.parse(Buffer.concat(ch)), raw = JSON.stringify(b);
  const doc = /"(inlineData|input_image|input_file|source|image_url|file_data)"/.test(raw);
  let out = { receipts: [] };
  if (doc) {
    reads++;
    if (reads === 7 || reads === 8) return send(429, { error: { details: [{ '@type': 'RetryInfo', retryDelay: '2s' }] } });
    await new Promise((r) => setTimeout(r, 150));
    // ملفات التجربة فيها الجواب الصحيح مكتوب داخلها، فنقدر نقارن آخر الرحلة بأولها
    const b64 = raw.match(/[A-Za-z0-9+/]{400,}={0,2}/g)?.join('') ?? '', T = Buffer.from(b64, 'base64').toString('latin1').match(/@@(.*?)@@/)?.[1];
    const i = n++, [vendor, category, amount, date, tag, vat] = JSON.parse(Buffer.from(T, 'hex').toString());
    const r = { title: category === 'سحب نقدي' ? category : `فاتورة ${vendor}`, vendor, category, amount, currency: 'SAR', date, hijri_date: null, time: null, receipt_no: `N${i}`, unsure: null, vat };
    if (tag === 'usd') r.currency = 'USD';
    if (tag === 'blur') Object.assign(r, { amount: null, unsure: 'المبلغ غير واضح' });
    out = tag === 'none' ? { receipts: [] } : tag === 'two' ? { receipts: [r, { ...r, amount: 33, receipt_no: 'x' }] } : { receipts: [r] };
  }
  if (raw.includes('Turn a question about company spending')) {
    const q = JSON.parse(raw.match(/Question: (\\".*?\\")/)[1].replace(/\\"/g, '"'));
    out = { metric: q.includes('طقس') ? 'unknown' : q.includes('كم فاتورة') ? 'count' : 'total', from: null, to: null, vendor: q.includes('أوبر') ? 'أوبر' : null, category: null, project: q.includes('مول') ? 'مول الرياض' : null, weekdays: q.includes('نهاية') ? [5, 6] : [], min: q.includes('50') ? 50 : null, max: null, group: q.includes('أي شهر') ? 'month' : 'none' };
  }
  const text = JSON.stringify(out);
  if (u.endsWith(':generateContent')) return b.contents[0].parts.at(-1).text ? send(200, { candidates: [{ content: { parts: [{ text }] } }] }) : send(400, {});
  if (u === '/responses') return b.text.format.strict ? send(200, { output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text }] }] }) : send(400, {});
  if (u === '/messages') return h['anthropic-version'] ? send(200, { content: [{ type: 'tool_use', input: out }] }) : send(400, {});
  if (u === '/chat/completions') return send(200, { choices: [{ message: { content: '```json\n' + text + '\n```' } }] });
  send(404, {});
}).listen(54322, () => console.log('mock ai 54322'));
