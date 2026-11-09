const crypto = require('node:crypto');
const db = require('./db');
const salon = require('../config/salon');
const t = require('./time');

const allServices = salon.serviceCategories.flatMap((c) => c.services);
const getService = (id) => allServices.find((s) => s.id === id);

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
  const last = t.addDays(today, salon.booking.maxDaysAhead);
  return date >= today && date <= last;
}

/**
 * Vrátí volné začátky termínů (v minutách) pro danou službu a den.
 */
function availableSlots(serviceId, date) {
  const service = getService(serviceId);
  if (!service || !t.isValidDate(date)) return [];
  if (!isWithinHorizon(date)) return [];
  if (isBlocked(date)) return [];

  const hours = salon.openingHours[t.weekday(date)];
  if (!hours) return [];

  const open = t.toMinutes(hours.open);
  const close = t.toMinutes(hours.close);
  const step = salon.booking.slotStepMinutes;
  const taken = bookingsOn(date);

  const now = t.nowLocal();
  const earliest = t.absMinutes(now.date, now.minutes) + salon.booking.minLeadHours * 60;

  const slots = [];
  for (let start = open; start + service.duration <= close; start += step) {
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
  for (let i = 0; i <= salon.booking.maxDaysAhead; i++) {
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

function canCustomerCancel(booking) {
  if (booking.status !== 'confirmed') return false;
  const now = t.nowLocal();
  const diff = t.absMinutes(booking.date, booking.start_min) - t.absMinutes(now.date, now.minutes);
  return diff >= salon.booking.cancelUntilHours * 60;
}

function cancelBooking(id) {
  db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(id);
}

/** Lidsky čitelný popis termínu. */
function describe(booking) {
  return {
    ...booking,
    dateText: t.formatDateCz(booking.date),
    timeText: `${t.fromMinutes(booking.start_min)}–${t.fromMinutes(booking.end_min)}`,
    startText: t.fromMinutes(booking.start_min),
  };
}

module.exports = {
  allServices, getService, availableSlots, availableDays, createBooking,
  getBookingByToken, getBookingById, canCustomerCancel, cancelBooking, describe,
  BookingError,
};
