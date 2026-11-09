const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const multer = require('multer');

const content = require('../src/content');
const db = require('../src/db');
const booking = require('../src/booking');
const mailer = require('../src/mailer');
const t = require('../src/time');
const { clean, toArray, slugify, rateLimit } = require('../src/helpers');

const router = express.Router();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const isProd = process.env.NODE_ENV === 'production';

// ---------------------------------------------------------------------
//  Přihlášení (podepsaná cookie, platnost 12 h)
// ---------------------------------------------------------------------

const COOKIE = 'kav_admin';
const sign = (v) => crypto.createHmac('sha256', SESSION_SECRET).update(v).digest('base64url');

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  const match = raw.split(/;\s*/).find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

function isAdmin(req) {
  const value = readCookie(req, COOKIE);
  if (!value) return false;
  const [expires, sig] = value.split('.');
  if (!expires || !sig || Number(expires) < Date.now()) return false;
  const expected = sign(expires);
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

router.use((req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex');
  res.locals.adminPath = req.baseUrl + req.path;
  if (req.path === '/prihlaseni' || isAdmin(req)) return next();
  res.redirect('/admin/prihlaseni');
});

const view = (res, name, data = {}) => res.render(`admin/${name}`, { title: 'Administrace', flash: '', ...data });
const back = (res, url, msg, hash = '') => res.redirect(`${url}${url.includes('?') ? '&' : '?'}zprava=${encodeURIComponent(msg)}${hash ? `#${hash}` : ''}`);
const safeBack = (v, fallback) => (typeof v === 'string' && /^\/admin(\/|\?|$)/.test(v) ? v : fallback);

router.get('/prihlaseni', (req, res) => view(res, 'login', { error: null }));

router.post('/prihlaseni', rateLimit(10, 15 * 60 * 1000), (req, res) => {
  const given = Buffer.from(sign(String(req.body.password || '')));
  const expected = Buffer.from(sign(ADMIN_PASSWORD));
  if (!crypto.timingSafeEqual(given, expected)) {
    return res.status(401).render('admin/login', { title: 'Administrace', error: 'Nesprávné heslo.' });
  }
  const expires = String(Date.now() + 12 * 60 * 60 * 1000);
  res.setHeader('Set-Cookie', `${COOKIE}=${expires}.${sign(expires)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200${isProd ? '; Secure' : ''}`);
  res.redirect('/admin/kalendar');
});

router.post('/odhlaseni', (req, res) => {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
  res.redirect('/admin/prihlaseni');
});

// Počty pro odznaky v menu
router.use((req, res, next) => {
  res.locals.unread = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE is_read = 0').get().n;
  res.locals.newVouchers = db.prepare("SELECT COUNT(*) AS n FROM voucher_orders WHERE status = 'new'").get().n;
  res.locals.smtp = mailer.smtpConfigured;
  res.locals.flash = clean(req.query.zprava, 300);
  res.locals.services = content.allServices();
  next();
});

// ---------------------------------------------------------------------
//  Rezervace – seznam
// ---------------------------------------------------------------------

router.get('/', (req, res) => {
  const today = t.nowLocal().date;
  const from = t.isValidDate(req.query.od || '') ? req.query.od : today;
  const showCancelled = req.query.zrusene === '1';
  const rows = db.prepare(`
    SELECT * FROM bookings
    WHERE date >= ? ${showCancelled ? '' : "AND status = 'confirmed'"}
    ORDER BY date, start_min LIMIT 300
  `).all(from).map(booking.describe);

  const days = [];
  for (const r of rows) {
    if (!days.length || days[days.length - 1].date !== r.date) days.push({ date: r.date, dateText: r.dateText, items: [] });
    days[days.length - 1].items.push(r);
  }

  view(res, 'dashboard', {
    days, from, today, showCancelled,
    blocked: db.prepare('SELECT * FROM blocked_days WHERE date >= ? ORDER BY date').all(today),
  });
});

router.post('/rezervace', (req, res) => {
  const values = {
    serviceId: clean(req.body.serviceId, 50),
    date: clean(req.body.date, 10),
    time: clean(req.body.time, 5),
    name: clean(req.body.name, 100),
    phone: clean(req.body.phone, 30) || '-',
    email: clean(req.body.email, 150),
    note: clean(req.body.note, 500),
  };
  const to = safeBack(req.body.back, '/admin');
  try {
    if (!values.name) throw new booking.BookingError('Vyplňte jméno.');
    booking.createBooking(values, { admin: true, source: 'admin' });
    back(res, to, 'Rezervace byla přidána.');
  } catch (err) {
    if (!(err instanceof booking.BookingError)) throw err;
    back(res, to, `Chyba: ${err.message}`);
  }
});

router.post('/rezervace/:id/zrusit', (req, res) => {
  booking.cancelBooking(Number(req.params.id));
  back(res, safeBack(req.body.back, '/admin'), 'Rezervace byla zrušena.');
});

router.post('/blokace', (req, res) => {
  const from = clean(req.body.from, 10);
  const to = clean(req.body.to, 10) || from;
  const reason = clean(req.body.reason, 100);
  if (!t.isValidDate(from) || !t.isValidDate(to) || to < from) return back(res, '/admin', 'Chyba: neplatné datum.');
  const insert = db.prepare('INSERT OR REPLACE INTO blocked_days (date, reason) VALUES (?, ?)');
  let count = 0;
  for (let d = from; d <= to && count < 366; d = t.addDays(d, 1), count++) insert.run(d, reason || null);
  back(res, '/admin', `Zablokováno dní: ${count}. Existující rezervace v těchto dnech zůstávají – případně je zrušte.`);
});

router.post('/blokace/:date/smazat', (req, res) => {
  db.prepare('DELETE FROM blocked_days WHERE date = ?').run(req.params.date);
  res.redirect('/admin');
});

// ---------------------------------------------------------------------
//  Týdenní kalendář
// ---------------------------------------------------------------------

router.get('/kalendar', (req, res) => {
  const today = t.nowLocal().date;
  const anchor = t.isValidDate(req.query.tyden || '') ? req.query.tyden : today;
  const monday = t.addDays(anchor, -((t.weekday(anchor) + 6) % 7));
  const sunday = t.addDays(monday, 6);
  const hours = content.get().openingHours;

  const bookings = db.prepare(`
    SELECT * FROM bookings WHERE date BETWEEN ? AND ? AND status = 'confirmed' ORDER BY start_min
  `).all(monday, sunday).map(booking.describe);
  const blocked = Object.fromEntries(
    db.prepare('SELECT * FROM blocked_days WHERE date BETWEEN ? AND ?').all(monday, sunday).map((b) => [b.date, b.reason || 'Volno']),
  );

  // Rozsah zobrazených hodin: otevírací doba + případné rezervace mimo ni
  let startMin = 24 * 60;
  let endMin = 0;
  Object.values(hours).filter(Boolean).forEach((h) => {
    startMin = Math.min(startMin, t.toMinutes(h.open));
    endMin = Math.max(endMin, t.toMinutes(h.close));
  });
  bookings.forEach((b) => { startMin = Math.min(startMin, b.start_min); endMin = Math.max(endMin, b.end_min); });
  if (startMin >= endMin) { startMin = 8 * 60; endMin = 18 * 60; }
  startMin = Math.floor(startMin / 60) * 60;
  endMin = Math.ceil(endMin / 60) * 60;

  const days = [];
  for (let i = 0; i < 7; i++) {
    const date = t.addDays(monday, i);
    const h = hours[t.weekday(date)];
    days.push({
      date,
      label: t.DAY_NAMES[t.weekday(date)],
      dayNum: Number(date.slice(8)),
      month: Number(date.slice(5, 7)),
      open: h ? t.toMinutes(h.open) : null,
      close: h ? t.toMinutes(h.close) : null,
      blocked: blocked[date] || null,
      isToday: date === today,
      items: bookings.filter((b) => b.date === date),
    });
  }

  const now = t.nowLocal();
  view(res, 'kalendar', {
    days, monday, startMin, endMin, today,
    nowMin: now.minutes,
    prev: t.addDays(monday, -7),
    next: t.addDays(monday, 7),
    rangeText: `${t.formatDateCz(monday, false)} – ${t.formatDateCz(sunday, false)}`,
  });
});

// ---------------------------------------------------------------------
//  Zákaznice
// ---------------------------------------------------------------------

function customers() {
  const map = new Map();
  const today = t.nowLocal().date;
  const rows = db.prepare('SELECT * FROM bookings ORDER BY date DESC, start_min DESC').all();
  for (const b of rows) {
    const key = booking.customerKey(b);
    if (!key) continue;
    if (!map.has(key)) map.set(key, { key, name: b.name, phone: b.phone, email: b.email, visits: 0, last: null, next: null, bookings: [] });
    const c = map.get(key);
    if (!c.email && b.email) c.email = b.email;
    c.bookings.push(b);
    if (b.status === 'confirmed') {
      if (b.date < today) { c.visits += 1; if (!c.last) c.last = b.date; } else c.next = b.date;
    }
  }
  return [...map.values()];
}

router.get('/zakaznice', (req, res) => {
  const q = clean(req.query.q, 60).toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  let list = customers();
  if (q) {
    list = list.filter((c) => c.name.toLowerCase().includes(q)
      || (c.email || '').toLowerCase().includes(q)
      || (qDigits.length >= 3 && String(c.phone).replace(/\D/g, '').includes(qDigits)));
  }
  list.sort((a, b) => a.name.localeCompare(b.name, 'cs'));
  view(res, 'zakaznice', { list, q });
});

router.get('/zakaznice/:key', (req, res, next) => {
  const c = customers().find((x) => x.key === req.params.key);
  if (!c) return next();
  const notes = db.prepare('SELECT * FROM customer_notes WHERE customer_key = ? ORDER BY created_at DESC').all(c.key);
  const spent = c.bookings.filter((b) => b.status === 'confirmed' && b.date < t.nowLocal().date)
    .reduce((sum, b) => sum + (b.price || 0), 0);
  view(res, 'zakaznice-detail', { c, bookings: c.bookings.map(booking.describe), notes, spent, today: t.nowLocal().date });
});

router.post('/zakaznice/:key/poznamka', (req, res) => {
  const text = clean(req.body.text, 2000);
  if (text) db.prepare('INSERT INTO customer_notes (customer_key, text) VALUES (?, ?)').run(req.params.key, text);
  res.redirect(`/admin/zakaznice/${encodeURIComponent(req.params.key)}`);
});

router.post('/zakaznice/:key/poznamka/:id/smazat', (req, res) => {
  db.prepare('DELETE FROM customer_notes WHERE id = ? AND customer_key = ?').run(Number(req.params.id), req.params.key);
  res.redirect(`/admin/zakaznice/${encodeURIComponent(req.params.key)}`);
});

// ---------------------------------------------------------------------
//  Zprávy
// ---------------------------------------------------------------------

router.get('/zpravy', (req, res) => {
  const messages = db.prepare('SELECT * FROM messages ORDER BY created_at DESC LIMIT 200').all();
  view(res, 'zpravy', { messages });
});

router.post('/zpravy/precteno', (req, res) => {
  db.prepare('UPDATE messages SET is_read = 1').run();
  res.redirect('/admin/zpravy');
});

// ---------------------------------------------------------------------
//  Dárkové poukazy
// ---------------------------------------------------------------------

const VOUCHER_STATUS = { new: 'Nová', paid: 'Zaplaceno', issued: 'Předáno', used: 'Uplatněno', cancelled: 'Zrušeno' };

router.get('/poukazy', (req, res) => {
  const orders = db.prepare('SELECT * FROM voucher_orders ORDER BY created_at DESC LIMIT 300').all();
  view(res, 'poukazy', { orders, VOUCHER_STATUS });
});

router.post('/poukazy/:id/stav', (req, res) => {
  if (VOUCHER_STATUS[req.body.status]) {
    db.prepare('UPDATE voucher_orders SET status = ? WHERE id = ?').run(req.body.status, Number(req.params.id));
  }
  res.redirect('/admin/poukazy');
});

router.get('/poukazy/:id/tisk', (req, res, next) => {
  const order = db.prepare('SELECT * FROM voucher_orders WHERE id = ?').get(Number(req.params.id));
  if (!order) return next();
  const created = new Date(`${order.created_at.replace(' ', 'T')}Z`);
  const validUntil = new Date(created);
  validUntil.setMonth(validUntil.getMonth() + content.get().vouchers.validityMonths);
  res.render('admin/poukaz-tisk', { order, validUntil: validUntil.toLocaleDateString('cs-CZ') });
});

// ---------------------------------------------------------------------
//  Úprava obsahu webu
// ---------------------------------------------------------------------

router.get('/obsah', (req, res) => view(res, 'obsah', { c: content.get() }));

const int = (v, min, max, fallback) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

const sections = {
  kontakt(body, c) {
    return {
      tagline: clean(body.tagline, 120) || c.tagline,
      contact: {
        ...c.contact,
        street: clean(body.street, 120),
        city: clean(body.city, 120),
        phone: clean(body.phone, 30),
        phoneHref: `+420${clean(body.phone, 30).replace(/\D/g, '').slice(-9)}`,
        email: clean(body.email, 150),
        mapQuery: clean(body.mapQuery, 200),
        social: { instagram: clean(body.instagram, 200), facebook: clean(body.facebook, 200) },
      },
      rating: {
        value: Math.min(5, Math.max(0, parseFloat(String(body.ratingValue).replace(',', '.')) || 0)),
        count: int(body.ratingCount, 0, 100000, 0),
        url: clean(body.ratingUrl, 500),
      },
      legal: { operator: clean(body.operator, 150), ico: clean(body.ico, 20) },
    };
  },

  hodiny(body) {
    const openingHours = {};
    for (let d = 0; d < 7; d++) {
      const h = body.hours?.[d] || {};
      const valid = /^\d{2}:\d{2}$/.test(h.open || '') && /^\d{2}:\d{2}$/.test(h.close || '') && h.open < h.close;
      openingHours[d] = h.closed || !valid ? null : { open: h.open, close: h.close };
    }
    return { openingHours };
  },

  cenik(body) {
    const used = new Set();
    const serviceCategories = toArray(body.categories).map((cat) => ({
      name: clean(cat.name, 80),
      services: toArray(cat.services).map((s) => {
        const name = clean(s.name, 100);
        let id = clean(s.id, 50) || slugify(name);
        while (used.has(id)) id = `${id}-2`;
        used.add(id);
        return {
          id,
          name,
          price: int(s.price, 0, 100000, 0),
          duration: Math.round(int(s.duration, 5, 600, 60) / 5) * 5,
          ...(s.priceFrom ? { priceFrom: true } : {}),
        };
      }).filter((s) => s.name),
    })).filter((cat) => cat.name && cat.services.length);
    if (!serviceCategories.length) throw new Error('Ceník musí obsahovat alespoň jednu službu.');
    return { serviceCategories };
  },

  texty(body) {
    return {
      about: {
        paragraphs: clean(body.paragraphs, 5000).split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter(Boolean),
        highlights: toArray(body.highlights).map((h) => ({ title: clean(h.title, 60), text: clean(h.text, 200) })).filter((h) => h.title),
      },
    };
  },

  recenze(body) {
    return {
      reviews: toArray(body.reviews).map((r) => ({
        author: clean(r.author, 80), stars: int(r.stars, 1, 5, 5), text: clean(r.text, 600),
      })).filter((r) => r.author && r.text),
    };
  },

  faq(body) {
    return { faq: toArray(body.faq).map((f) => ({ q: clean(f.q, 200), a: clean(f.a, 1500) })).filter((f) => f.q && f.a) };
  },

  poukazy(body) {
    const amounts = clean(body.amounts, 200).split(/[,;\s]+/).map((a) => parseInt(a, 10)).filter((a) => a > 0).slice(0, 8);
    return {
      vouchers: {
        amounts: amounts.length ? amounts : [500, 1000],
        minCustom: int(body.minCustom, 100, 10000, 300),
        validityMonths: int(body.validityMonths, 1, 36, 6),
        info: clean(body.info, 600),
      },
    };
  },

  rezervace(body, c) {
    return {
      booking: {
        ...c.booking,
        slotStepMinutes: [15, 30, 60].includes(Number(body.slotStepMinutes)) ? Number(body.slotStepMinutes) : 30,
        minLeadHours: int(body.minLeadHours, 0, 72, 2),
        maxDaysAhead: int(body.maxDaysAhead, 7, 365, 60),
        cancelUntilHours: int(body.cancelUntilHours, 0, 168, 12),
      },
    };
  },
};

router.post('/obsah/:section', (req, res, next) => {
  const handler = sections[req.params.section];
  if (!handler) return next();
  try {
    content.save(handler(req.body, content.get()));
    back(res, '/admin/obsah', 'Uloženo.', req.params.section);
  } catch (err) {
    back(res, '/admin/obsah', `Chyba: ${err.message}`, req.params.section);
  }
});

// ---------- Fotky (galerie a před/po) ----------

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/avif': '.avif' };

const upload = (folder) => multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const dir = path.join(db.uploadDir, folder);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => cb(null, crypto.randomBytes(10).toString('hex') + EXT[file.mimetype]),
  }),
  limits: { fileSize: 15 * 1024 * 1024, files: 30 },
  fileFilter: (req, file, cb) => cb(null, !!EXT[file.mimetype]),
});

function removeUpload(src) {
  if (typeof src !== 'string' || !src.startsWith('/uploads/')) return;
  const file = path.join(db.uploadDir, path.normalize(src.slice('/uploads/'.length)));
  if (file.startsWith(db.uploadDir)) fs.rm(file, { force: true }, () => {});
}

router.post('/obsah/galerie/nahrat', upload('galerie').array('photos', 30), (req, res) => {
  const files = req.files || [];
  const c = content.get();
  const alt = clean(req.body.alt, 120);
  content.save({ gallery: [...files.map((f) => ({ src: `/uploads/galerie/${f.filename}`, alt })), ...c.gallery] });
  back(res, '/admin/obsah', files.length ? `Nahráno fotek: ${files.length}.` : 'Chyba: žádný platný obrázek (JPG, PNG, WebP).', 'galerie');
});

router.post('/obsah/galerie/upravit', (req, res) => {
  const c = content.get();
  const items = toArray(req.body.items);
  const gallery = c.gallery.map((g, i) => ({ ...g, alt: clean(items[i]?.alt, 120) }))
    .filter((g, i) => {
      if (items[i]?.remove) { removeUpload(g.src); return false; }
      return true;
    });
  content.save({ gallery });
  back(res, '/admin/obsah', 'Galerie uložena.', 'galerie');
});

router.post('/obsah/pred-po/nahrat', upload('pred-po').fields([{ name: 'before', maxCount: 1 }, { name: 'after', maxCount: 1 }]), (req, res) => {
  const before = req.files?.before?.[0];
  const after = req.files?.after?.[0];
  if (!before || !after) {
    [before, after].forEach((f) => f && removeUpload(`/uploads/pred-po/${f.filename}`));
    return back(res, '/admin/obsah', 'Chyba: nahrajte obě fotky (před i po).', 'pred-po');
  }
  content.save({
    beforeAfter: [...content.get().beforeAfter, {
      before: `/uploads/pred-po/${before.filename}`,
      after: `/uploads/pred-po/${after.filename}`,
      label: clean(req.body.label, 80),
    }],
  });
  back(res, '/admin/obsah', 'Proměna přidána.', 'pred-po');
});

router.post('/obsah/pred-po/:index/smazat', (req, res) => {
  const list = [...content.get().beforeAfter];
  const [removed] = list.splice(Number(req.params.index), 1);
  if (removed) { removeUpload(removed.before); removeUpload(removed.after); }
  content.save({ beforeAfter: list });
  back(res, '/admin/obsah', 'Proměna smazána.', 'pred-po');
});

module.exports = router;
