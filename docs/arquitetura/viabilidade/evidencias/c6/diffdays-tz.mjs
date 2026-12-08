// Compara o diffDays do front (Date local + Math.round) com um diffDays em UTC, em vários fusos, para todos os pares de 2026.
const pad = (n) => String(n).padStart(2, '0');
const local = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const webDiff = (a, b) => Math.round((local(b) - local(a)) / 86_400_000);
const utc = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const utcDiff = (a, b) => Math.round((utc(b) - utc(a)) / 86_400_000);
const days = [];
for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += 86_400_000) { const d = new Date(t); days.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`); }
let pairs = 0, diff = 0;
for (let i = 0; i < days.length; i++) for (let j = Math.max(0, i - 40); j < Math.min(days.length, i + 40); j++) { pairs++; if (webDiff(days[i], days[j]) !== utcDiff(days[i], days[j])) diff++; }
console.log(`TZ=${process.env.TZ} pares=${pairs} divergências=${diff}`);
