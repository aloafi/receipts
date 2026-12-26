'use client';
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="gate"><div className="paper gate-paper"><h1>صار خلل في الصفحة</h1><p>فواتيرك محفوظة وما تأثرت. جرّب مرة ثانية.</p>
      <button className="btn main wide" onClick={reset}>جرّب مرة ثانية</button><button className="btn quiet wide" onClick={() => location.reload()}>تحديث الصفحة</button></div></main>
  );
}
