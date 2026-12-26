// نركّب التاريخ من أجزائه، لأن شكله الجاهز يختلف بين المتصفحات وإصداراتها
const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit', calendar: 'gregory', numberingSystem: 'latn' });
export const dayOf = (t: string | number | Date) => { const p = Object.fromEntries(parts.formatToParts(new Date(t)).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
export const today = () => dayOf(Date.now());
