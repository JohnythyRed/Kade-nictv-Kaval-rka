// Práce s časem v časovém pásmu salonu (nezávisle na pásmu serveru).
const TZ = 'Europe/Prague';

const pad = (n) => String(n).padStart(2, '0');

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function fromMinutes(min) {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

function isValidDate(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function dayNumber(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

function dateFromDayNumber(n) {
  const dt = new Date(n * 86400000);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function weekday(dateStr) {
  return new Date(dayNumber(dateStr) * 86400000).getUTCDay();
}

function addDays(dateStr, n) {
  return dateFromDayNumber(dayNumber(dateStr) + n);
}

// Aktuální datum a minuta dne v Praze.
function nowLocal(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

// "Absolutní" minuty v místním čase – pro porovnávání termínů.
function absMinutes(dateStr, minutes) {
  return dayNumber(dateStr) * 1440 + minutes;
}

const DAY_NAMES = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];
const MONTHS_GEN = ['ledna', 'února', 'března', 'dubna', 'května', 'června',
  'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];

function formatDateCz(dateStr, withDay = true) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const base = `${d}. ${MONTHS_GEN[m - 1]} ${y}`;
  return withDay ? `${DAY_NAMES[weekday(dateStr)]} ${base}` : base;
}

module.exports = {
  toMinutes, fromMinutes, isValidDate, weekday, addDays, nowLocal, absMinutes,
  formatDateCz, DAY_NAMES,
};
