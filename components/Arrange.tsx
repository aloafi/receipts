'use client';
import { useState } from 'react';
import { BLOCKS, LOOK, type Block } from '@/lib/types';
import { Dialog, I } from './ui';

/** يختار المالك وش يظهر في «النظرة» وترتيبه */
export function Arrange({ look, save, onClose }: { look: Block[]; save: (l: Block[]) => Promise<void>; onClose: () => void }) {
  const [on, setOn] = useState<Block[]>(look), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const move = (i: number, k: number) => setOn((l) => { const n = [...l]; [n[i], n[i + k]] = [n[i + k], n[i]]; return n; });
  const off = (Object.keys(BLOCKS) as Block[]).filter((b) => !on.includes(b));
  return (
    <Dialog title="رتّب النظرة" onClose={onClose}>
      <p className="lead">نفس الترتيب يطلع لمديرك إذا فتح رابط الملخص.</p>
      <ul className="arrange">
        {on.map((b, i) => <li key={b}><label className="check"><input type="checkbox" checked onChange={() => setOn(on.filter((x) => x !== b))} /><span>{BLOCKS[b]}</span></label>
          <button className="icon" aria-label={`ارفع ${BLOCKS[b]}`} disabled={i === 0} onClick={() => move(i, -1)}><I.arrow /></button><button className="icon" aria-label={`نزّل ${BLOCKS[b]}`} disabled={i === on.length - 1} onClick={() => move(i, 1)}><I.arrow className="down" /></button></li>)}
        {off.map((b) => <li key={b} className="off"><label className="check"><input type="checkbox" checked={false} onChange={() => setOn([...on, b])} /><span>{BLOCKS[b]}</span></label></li>)}
      </ul>
      {err && <p className="hint bad" role="alert">{err}</p>}
      <div className="pair"><button className="btn main" disabled={busy || !on.length} onClick={async () => { setBusy(true); setErr(''); try { await save(on); onClose(); } catch { setErr('ما انحفظ، جرّب مرة ثانية'); setBusy(false); } }}>حفظ</button><button className="btn quiet" disabled={busy} onClick={() => setOn(LOOK)}>الترتيب الأصلي</button></div>
    </Dialog>
  );
}
