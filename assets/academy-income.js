// The Income section of Camila's tools: adds up the bookkeeping summary for one stretch of time and draws it.
import { esc } from '/assets/academy-client.js';

export const usd = (c, cur = 'usd') => (c / 100).toLocaleString('en-US', { style: 'currency', currency: cur.toUpperCase() });
const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const sum = (a) => a.reduce((n, x) => n + x, 0);
const sayDay = (d) => { const [y, m, n] = d.split('-').map(Number); return `${NAMES[m - 1]} ${n}, ${y}`; };

/** The months a choice covers: "12m" is this month and the eleven before it, otherwise a year. */
export function monthsOf(period, thisMonth) {
  const [y, m] = thisMonth.split('-').map(Number);
  const at = (i) => { const d = new Date(Date.UTC(period === '12m' ? y : Number(period), (period === '12m' ? m - 12 : 0) + i, 1)); return d.toISOString().slice(0, 7); };
  return Array.from({ length: 12 }, (_, i) => at(i));
}

export function addUp(books, period, thisMonth) {
  const months = monthsOf(period, thisMonth);
  const kinds = books.accounts
    .map((a) => ({ name: a.name, amount: sum(months.map((m) => a.months[m] || 0)) }))
    .filter((k) => k.amount).sort((a, b) => b.amount - a.amount);
  const byMonth = months.map((m) => ({ month: m, amount: sum(books.accounts.map((a) => a.months[m] || 0)) }));
  const years = [];
  for (let y = Number(books.since.slice(0, 4)); y <= Number(thisMonth.slice(0, 4)); y++) {
    years.push({ year: String(y), amount: sum(books.accounts.flatMap((a) => Object.entries(a.months).filter(([m]) => m.startsWith(`${y}-`)).map(([, c]) => c))) });
  }
  return { total: sum(kinds.map((k) => k.amount)), kinds, byMonth, years };
}

export function drawIncome(box, books, period) {
  if (!books) {
    box.innerHTML = '<p class="muted">Your income from your bookkeeping will show here once Woody connects it.</p>';
    return;
  }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  const thisMonth = today.slice(0, 7), thisYear = today.slice(0, 4);
  period ||= thisYear;
  const d = addUp(books, period, thisMonth);
  const top = Math.max(1, ...d.byMonth.map((m) => m.amount));
  const asOf = sayDay(new Date(books.asOf).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }));
  const stale = Date.now() - Date.parse(books.asOf) > 3 * 864e5;
  const owed = books.invoices.filter((i) => i.open).sort((a, b) => (a.day < b.day ? -1 : 1));
  const recent = [...books.invoices].sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, 12);
  const pill = (i) => !i.open ? '<span class="pill on">Paid</span>' : i.open === i.billed ? '<span class="pill off">Not paid yet</span>' : `<span class="pill off">${esc(usd(i.open))} left</span>`;
  const label = period === '12m' ? 'the last 12 months' : period === thisYear ? `${period} so far` : period;
  box.innerHTML = `
    <div class="ac-periods" role="group" aria-label="Which stretch of time">${[...d.years.map((y) => [y.year, y.year]).reverse(), ['12m', 'Last 12 months']]
      .map(([k, t]) => `<button type="button" data-period="${k}" aria-pressed="${k === period}">${t}</button>`).join('')}</div>
    <p class="ac-total">${esc(usd(d.total))}</p>
    <p class="fine">Money that came in, ${esc(label)}. From your bookkeeping, as of ${esc(asOf)}.${stale ? ' That is more than three days old, so let Woody know.' : ''}</p>

    <h3>Where it came from</h3>
    ${d.kinds.length ? `<table class="ac-table"><tbody>${d.kinds.map((k) => `<tr><td>${esc(k.name)}</td><td class="num">${esc(usd(k.amount))}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Nothing yet.</p>'}

    <h3>By month</h3>
    <div class="ac-months">${d.byMonth.map((m) => `<div><span>${NAMES[Number(m.month.slice(5)) - 1]}${period === '12m' ? ` ’${m.month.slice(2, 4)}` : ''}</span><i><b style="width:${Math.max(0, (m.amount / top) * 100).toFixed(1)}%"></b></i><span class="num">${m.month > thisMonth ? '' : esc(usd(m.amount))}</span></div>`).join('')}</div>

    <h3>Year by year</h3>
    <table class="ac-table"><tbody>${d.years.map((y) => `<tr><td>${y.year}${y.year === thisYear ? ' so far' : ''}</td><td class="num">${esc(usd(y.amount))}</td></tr>`).join('')}</tbody></table>

    <h3>Invoices</h3>
    <p>${owed.length ? `<strong>${esc(usd(sum(owed.map((i) => i.open))))}</strong> still to be paid, on ${owed.length} ${owed.length === 1 ? 'invoice' : 'invoices'}.` : 'Every invoice is paid.'}</p>
    ${recent.length ? `<div class="ac-scroll"><table class="ac-table"><thead><tr><th>Date</th><th>Who</th><th>Amount</th><th>Payment</th></tr></thead><tbody>${[...owed.filter((i) => !recent.includes(i)), ...recent].map((i) => `<tr>
      <td>${esc(sayDay(i.day))}${i.no ? `<br><span class="fine">No. ${esc(i.no)}</span>` : ''}</td><td>${esc(i.who || 'No name on it')}</td><td>${esc(usd(i.billed))}</td><td>${pill(i)}</td></tr>`).join('')}</tbody></table></div>
    <p class="fine">Every unpaid invoice, and your 12 latest.</p>` : ''}`;
  box.querySelectorAll('[data-period]').forEach((b) => b.addEventListener('click', () => {
    drawIncome(box, books, b.dataset.period);
    box.querySelector(`[data-period="${b.dataset.period}"]`).focus();
  }));
}
