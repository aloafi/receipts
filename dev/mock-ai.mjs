// ذكاء اصطناعي وهمي للتجربة: يتأكد من شكل الطلب لكل مزوّد ويرد مثل ردّه الحقيقي
import { createServer } from 'node:http';
const POOL = [
  ['فاتورة أوبر', 'أوبر', 'مواصلات', 18, 64], ['فاتورة أوبر', 'أوبر', 'مواصلات', 22, 90], ['فاتورة أوبر', 'أوبر', 'مواصلات', 15, 48], ['فاتورة كريم', 'كريم', 'مواصلات', 20, 70],
  ['فاتورة جرير', 'مكتبة جرير', 'مشتريات ومكتب', 60, 540], ['فاتورة هنقرستيشن', 'هنقرستيشن', 'أكل وضيافة', 35, 180], ['سحب نقدي', 'مصرف الراجحي', 'سحب نقدي', 200, 900],
  ['فاتورة الدريس', 'الدريس', 'وقود', 60, 160], ['فاتورة STC', 'STC', 'اتصالات وإنترنت', 230, 345],
];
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
    const i = n++, p = POOL[(i * 7 + (i >> 3)) % POOL.length], day = new Date(Date.now() - ((i * i * 3 + i * 5) % 150) * 864e5).toISOString().slice(0, 10);
    const amount = Math.round((p[3] + ((i * 37) % 100) / 100 * (p[4] - p[3])) * 100) / 100;
    const r = { title: p[0], vendor: p[1], category: p[2], amount, currency: 'SAR', date: day, hijri_date: null, time: null, receipt_no: `N${i}`, unsure: null };
    if (i === 5) Object.assign(r, { currency: 'USD', title: 'فاتورة فندق', vendor: 'هيلتون', category: 'سكن وفنادق' });
    if (i === 9) Object.assign(r, { amount: null, unsure: 'المبلغ غير واضح' });
    out = i === 12 ? { receipts: [] } : i === 14 ? { receipts: [r, { ...r, amount: 33, receipt_no: 'x' }] } : { receipts: [r] };
  }
  const text = JSON.stringify(out);
  if (u.endsWith(':generateContent')) return b.contents[0].parts.at(-1).text ? send(200, { candidates: [{ content: { parts: [{ text }] } }] }) : send(400, {});
  if (u === '/responses') return b.text.format.strict ? send(200, { output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text }] }] }) : send(400, {});
  if (u === '/messages') return h['anthropic-version'] ? send(200, { content: [{ type: 'tool_use', input: out }] }) : send(400, {});
  if (u === '/chat/completions') return send(200, { choices: [{ message: { content: '```json\n' + text + '\n```' } }] });
  send(404, {});
}).listen(54322, () => console.log('mock ai 54322'));
