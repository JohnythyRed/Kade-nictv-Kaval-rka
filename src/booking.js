const crypto = require('node:crypto');
const db = require('./db');
const content = require('./content');
const t = require('./time');

const MAX_COMBINED = 4;

/**
 * Vrátí službu podle id. Více služeb najednou (např. střih + barvení) se předává
 * jako id oddělená čárkou – vrátí se jedna „složená“ služba se součtem délky a ceny.
 */
function getService(id) {
  const all = content.allServices();
  const ids = [...new Set(String(id || '').split(',').map((s) => s.trim()).filter(Boolean))];
  if (!ids.length || ids.length > MAX_COMBINED) return null;
  const parts = ids.map((i) => all.find((s) => s.id === i));
  if (parts.some((p) => !p)) return null;
  if (parts.length === 1) return parts[0];
  return {
    id: parts.map((p) => p.id).join(','),
    name: parts.map((p) => p.name).join(' + '),
    price: parts.reduce((sum, p) => sum + p.price, 0),
    duration: parts.reduce((sum, p) => sum + p.duration, 0),
    priceFrom: parts.some((p) => p.priceFrom),
  };
}
const settings = () => content.get().booking;

function isBlocked(date) {
  return !!db.prepare('SELECT 1 FROM blocked_days WHERE date = ?').get(date);
}

function bookingsOn(date) {
  return db.prepare(
    "SELECT start_min, end_min FROM bookings WHERE date = ? AND status = 'confirmed'",
  ).all(date);
}

function isWithinHorizon(date) {
  const today = t.nowLocal().date;
  return date >= today && date <= t.addDays(today, settings().maxDaysAhead);
}

/** Volné začátky termínů (v minutách) pro danou službu a den. */
function availableSlots(serviceId, date) {
  const service = getService(serviceId);
  if (!service || !t.isValidDate(date)) return [];
  if (!isWithinHorizon(date) || isBlocked(date)) return [];

  const hours = content.get().openingHours[t.weekday(date)];
  if (!hours) return [];

  const open = t.toMinutes(hours.open);
  const close = t.toMinutes(hours.close);
  const step = settings().slotStepMinutes;
  const taken = bookingsOn(date);
  const now = t.nowLocal();
  const earliest = t.absMinutes(now.date, now.minutes) + settings().minLeadHours * 60;

  const slots = [];
  // Začátky zarovnané na krok (např. :00 a :30) i při otevírání v „nekulatý“ čas
  for (let start = Math.ceil(open / step) * step; start + service.duration <= close; start += step) {
    const end = start + service.duration;
    if (t.absMinutes(date, start) < earliest) continue;
    if (taken.some((b) => start < b.end_min && end > b.start_min)) continue;
    slots.push(start);
  }
  return slots;
}

/** Mapa {datum: true/false} – zda je v daný den nějaký volný termín. */
function availableDays(serviceId) {
  const today = t.nowLocal().date;
  const result = {};
  for (let i = 0; i <= settings().maxDaysAhead; i++) {
    const date = t.addDays(today, i);
    result[date] = availableSlots(serviceId, date).length > 0;
  }
  return result;
}

class BookingError extends Error {}

/** Vytvoří rezervaci; kontrola dostupnosti i zápis probíhají v jedné transakci. */
function createBooking(data, opts = {}) {
  const service = getService(data.serviceId);
  if (!service) throw new BookingError('Vybraná služba neexistuje.');
  if (!t.isValidDate(data.date)) throw new BookingError('Neplatné datum.');
  if (!/^\d{2}:\d{2}$/.test(data.time || '')) throw new BookingError('Neplatný čas.');

  const start = t.toMinutes(data.time);
  const end = start + service.duration;
  const token = crypto.randomBytes(24).toString('base64url');

  db.exec('BEGIN IMMEDIATE');
  try {
    if (opts.admin) {
      // Admin může vložit libovolný čas – hlídá se jen kolize s jinou rezervací.
      if (end > 24 * 60) throw new BookingError('Termín přesahuje půlnoc.');
      if (bookingsOn(data.date).some((b) => start < b.end_min && end > b.start_min)) {
        throw new BookingError('V tomto čase už je jiná rezervace.');
      }
    } else if (!availableSlots(service.id, data.date).includes(start)) {
      throw new BookingError('Tento termín už bohužel není volný. Vyberte prosím jiný.');
    }
    const info = db.prepare(`
      INSERT INTO bookings (token, service_id, service_name, price, date, start_min, end_min,
                            name, email, phone, note, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(token, service.id, service.name, service.price, data.date, start, end,
      data.name, data.email || null, data.phone, data.note || null, opts.source || 'web');
    db.exec('COMMIT');
    return getBookingById(Number(info.lastInsertRowid));
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function getBookingById(id) {
  return db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
}

function getBookingByToken(token) {
  return db.prepare('SELECT * FROM bookings WHERE token = ?').get(token);
}

function minutesUntil(b) {
  const now = t.nowLocal();
  return t.absMinutes(b.date, b.start_min) - t.absMinutes(now.date, now.minutes);
}

function canCustomerCancel(b) {
  return b.status === 'confirmed' && minutesUntil(b) >= settings().cancelUntilHours * 60;
}

function cancelBooking(id) {
  db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(id);
}

/** Klíč zákaznice pro kartu: posledních 9 číslic telefonu, jinak e-mail. */
function customerKey(b) {
  const digits = String(b.phone || '').replace(/\D/g, '');
  if (digits.length >= 9) return digits.slice(-9);
  return b.email ? b.email.toLowerCase() : null;
}

/** Lidsky čitelný popis termínu. */
function describe(b) {
  return {
    ...b,
    dateText: t.formatDateCz(b.date),
    timeText: `${t.fromMinutes(b.start_min)}–${t.fromMinutes(b.end_min)}`,
    startText: t.fromMinutes(b.start_min),
    customerKey: customerKey(b),
  };
}

// ---------- Kalendář (.ics, Google) ----------

const compact = (date, min) => `${date.replace(/-/g, '')}T${t.fromMinutes(min).replace(':', '')}00`;
const icsEscape = (s) => String(s).replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');

function calendarEvent(b) {
  const c = content.get();
  return {
    title: `${b.service_name} – ${c.name}`,
    location: `${c.contact.street}, ${c.contact.city}`,
    details: `Rezervace v ${c.name}. Telefon: ${c.contact.phone}`,
  };
}

function toIcs(b) {
  const ev = calendarEvent(b);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kadernictvi Kavalirka//Rezervace//CS', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VTIMEZONE', 'TZID:Europe/Prague',
    'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
    'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:booking-${b.id}@kadernictvi-kavalirka`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=Europe/Prague:${compact(b.date, b.start_min)}`,
    `DTEND;TZID=Europe/Prague:${compact(b.date, b.end_min)}`,
    `SUMMARY:${icsEscape(ev.title)}`,
    `LOCATION:${icsEscape(ev.location)}`,
    `DESCRIPTION:${icsEscape(ev.details)}`,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(ev.title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

function googleCalendarUrl(b) {
  const ev = calendarEvent(b);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: ev.title,
    dates: `${compact(b.date, b.start_min)}/${compact(b.date, b.end_min)}`,
    ctz: 'Europe/Prague',
    location: ev.location,
    details: ev.details,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

// ---------- Připomínky ----------

/** Potvrzené rezervace, kterým je potřeba poslat připomínku (cca 24 h předem). */
function dueReminders() {
  const now = t.nowLocal();
  const rows = db.prepare(`
    SELECT * FROM bookings
    WHERE status = 'confirmed' AND reminder_sent = 0 AND email IS NOT NULL AND email != ''
      AND date BETWEEN ? AND ?
  `).all(now.date, t.addDays(now.date, 2));
  return rows.filter((b) => {
    const until = minutesUntil(b);
    // Pošle se 24 h předem; rezervace vytvořené méně než 24 h předem připomínku nedostávají.
    const createdLocal = t.nowLocal(new Date(`${b.created_at.replace(' ', 'T')}Z`));
    const leadAtCreation = t.absMinutes(b.date, b.start_min) - t.absMinutes(createdLocal.date, createdLocal.minutes);
    return until > 0 && until <= 24 * 60 && leadAtCreation > 24 * 60;
  });
}

function markReminded(id) {
  db.prepare('UPDATE bookings SET reminder_sent = 1 WHERE id = ?').run(id);
}

module.exports = {
  getService, availableSlots, availableDays, createBooking, getBookingByToken, getBookingById,
  canCustomerCancel, cancelBooking, describe, customerKey, toIcs, googleCalendarUrl,
  dueReminders, markReminded, BookingError,
};
