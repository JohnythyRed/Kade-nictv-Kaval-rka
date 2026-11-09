const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');

const salon = require('./config/salon');
const db = require('./src/db');
const booking = require('./src/booking');
const mailer = require('./src/mailer');
const t = require('./src/time');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const isProd = process.env.NODE_ENV === 'production';

if (!process.env.ADMIN_PASSWORD) {
  console.warn('⚠️  ADMIN_PASSWORD není nastaveno – administrace používá výchozí heslo "admin".');
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: isProd ? '7d' : 0 }));

app.use((req, res, next) => {
  res.locals.salon = salon;
  res.locals.t = t;
  res.locals.path = req.path;
  res.locals.formatPrice = (s) => `${s.priceFrom ? 'od ' : ''}${s.price.toLocaleString('cs-CZ')} Kč`;
  next();
});

// ---------------------------------------------------------------------
//  Pomocné funkce
// ---------------------------------------------------------------------

const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const isPhone = (v) => /^[+\d][\d\s]{7,16}$/.test(v);

// Jednoduché omezení počtu odeslání formulářů z jedné IP.
const hits = new Map();
function rateLimit(max, windowMs) {
  return (req, res, next) => {
    const key = `${req.path}|${req.ip}`;
    const now = Date.now();
    const list = (hits.get(key) || []).filter((ts) => now - ts < windowMs);
    if (list.length >= max) {
      return res.status(429).render('message', {
        title: 'Příliš mnoho požadavků',
        heading: 'Zkuste to prosím za chvíli',
        text: 'Z vašeho připojení přišlo v krátké době příliš mnoho požadavků.',
      });
    }
    list.push(now);
    hits.set(key, list);
    next();
  };
}
setInterval(() => hits.clear(), 60 * 60 * 1000).unref();

// ---------------------------------------------------------------------
//  Veřejné stránky
// ---------------------------------------------------------------------

app.get('/', (req, res) => res.render('index', { title: null }));
app.get('/sluzby', (req, res) => res.render('sluzby', { title: 'Služby a ceník' }));
app.get('/galerie', (req, res) => res.render('galerie', { title: 'Galerie' }));
app.get('/o-nas', (req, res) => res.render('o-nas', { title: 'O nás' }));

app.get('/kontakt', (req, res) => {
  res.render('kontakt', { title: 'Kontakt', errors: [], values: {}, sent: req.query.odeslano === '1' });
});

app.post('/kontakt', rateLimit(5, 60 * 60 * 1000), async (req, res) => {
  const values = {
    name: clean(req.body.name, 100),
    email: clean(req.body.email, 150),
    phone: clean(req.body.phone, 30),
    message: clean(req.body.message, 3000),
  };
  // Honeypot proti robotům – skryté pole musí zůstat prázdné.
  if (req.body.website) return res.redirect('/kontakt?odeslano=1');

  const errors = [];
  if (!values.name) errors.push('Vyplňte prosím jméno.');
  if (!isEmail(values.email)) errors.push('Zadejte platný e-mail.');
  if (values.phone && !isPhone(values.phone)) errors.push('Telefon není ve správném tvaru.');
  if (values.message.length < 5) errors.push('Napište nám prosím zprávu.');
  if (errors.length) {
    return res.status(400).render('kontakt', { title: 'Kontakt', errors, values, sent: false });
  }

  db.prepare('INSERT INTO messages (name, email, phone, message) VALUES (?, ?, ?, ?)')
    .run(values.name, values.email, values.phone || null, values.message);
  await mailer.sendContactMessage(values);
  res.redirect('/kontakt?odeslano=1');
});

// ---------------------------------------------------------------------
//  Rezervace
// ---------------------------------------------------------------------

app.get('/rezervace', (req, res) => {
  res.render('rezervace', {
    title: 'Rezervace termínu',
    errors: [],
    values: { serviceId: clean(req.query.sluzba, 50) },
  });
});

app.get('/api/dny', (req, res) => {
  if (!booking.getService(req.query.sluzba)) return res.status(400).json({ error: 'Neznámá služba' });
  res.json({ today: t.nowLocal().date, days: booking.availableDays(req.query.sluzba) });
});

app.get('/api/terminy', (req, res) => {
  const slots = booking.availableSlots(req.query.sluzba, req.query.datum).map(t.fromMinutes);
  res.json({ slots });
});

app.post('/rezervace', rateLimit(10, 60 * 60 * 1000), async (req, res) => {
  const values = {
    serviceId: clean(req.body.serviceId, 50),
    date: clean(req.body.date, 10),
    time: clean(req.body.time, 5),
    name: clean(req.body.name, 100),
    email: clean(req.body.email, 150),
    phone: clean(req.body.phone, 30),
    note: clean(req.body.note, 500),
  };
  const errors = [];
  if (req.body.website) errors.push('Formulář se nepodařilo odeslat.');
  if (!booking.getService(values.serviceId)) errors.push('Vyberte prosím službu.');
  if (!values.date || !values.time) errors.push('Vyberte prosím datum a čas.');
  if (!values.name) errors.push('Vyplňte prosím jméno.');
  if (!isEmail(values.email)) errors.push('Zadejte platný e-mail – pošleme na něj potvrzení.');
  if (!isPhone(values.phone)) errors.push('Zadejte platné telefonní číslo.');
  if (!req.body.consent) errors.push('Potvrďte prosím souhlas se zpracováním údajů.');

  if (!errors.length) {
    try {
      const created = booking.describe(booking.createBooking(values));
      await Promise.all([
        mailer.sendBookingConfirmation(created, BASE_URL),
        mailer.sendBookingNotice(created),
      ]);
      return res.redirect(`/rezervace/hotovo/${created.token}`);
    } catch (err) {
      if (!(err instanceof booking.BookingError)) throw err;
      errors.push(err.message);
    }
  }
  res.status(400).render('rezervace', { title: 'Rezervace termínu', errors, values });
});

function findByToken(req, res) {
  const found = booking.getBookingByToken(String(req.params.token));
  if (!found) {
    res.status(404).render('message', {
      title: 'Rezervace nenalezena',
      heading: 'Rezervace nenalezena',
      text: 'Odkaz je neplatný nebo rezervace již neexistuje.',
    });
    return null;
  }
  return booking.describe(found);
}

app.get('/rezervace/hotovo/:token', (req, res) => {
  const b = findByToken(req, res);
  if (b) res.render('rezervace-hotovo', { title: 'Rezervace potvrzena', b });
});

app.get('/rezervace/zrusit/:token', (req, res) => {
  const b = findByToken(req, res);
  if (b) res.render('rezervace-zrusit', { title: 'Zrušení rezervace', b, canCancel: booking.canCustomerCancel(b), done: false });
});

app.post('/rezervace/zrusit/:token', async (req, res) => {
  const b = findByToken(req, res);
  if (!b) return;
  const canCancel = booking.canCustomerCancel(b);
  if (canCancel) {
    booking.cancelBooking(b.id);
    await mailer.sendCancellationNotice(b);
  }
  res.render('rezervace-zrusit', { title: 'Zrušení rezervace', b, canCancel, done: canCancel });
});

// ---------------------------------------------------------------------
//  Administrace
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
  return sig.length === expected.length
    && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

function requireAdmin(req, res, next) {
  if (isAdmin(req)) return next();
  res.redirect('/admin/prihlaseni');
}

const adminView = (res, view, data) => res.render(`admin/${view}`, { title: 'Administrace', ...data });

app.get('/admin/prihlaseni', (req, res) => adminView(res, 'login', { error: null }));

app.post('/admin/prihlaseni', rateLimit(10, 15 * 60 * 1000), (req, res) => {
  const given = Buffer.from(sign(String(req.body.password || '')));
  const expected = Buffer.from(sign(ADMIN_PASSWORD));
  if (!crypto.timingSafeEqual(given, expected)) {
    return res.status(401).render('admin/login', { title: 'Administrace', error: 'Nesprávné heslo.' });
  }
  const expires = String(Date.now() + 12 * 60 * 60 * 1000);
  res.setHeader('Set-Cookie', `${COOKIE}=${expires}.${sign(expires)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200${isProd ? '; Secure' : ''}`);
  res.redirect('/admin');
});

app.post('/admin/odhlaseni', (req, res) => {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
  res.redirect('/admin/prihlaseni');
});

app.get('/admin', requireAdmin, (req, res) => {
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

  adminView(res, 'dashboard', {
    days, from, today, showCancelled,
    blocked: db.prepare('SELECT * FROM blocked_days WHERE date >= ? ORDER BY date').all(today),
    unread: db.prepare('SELECT COUNT(*) AS n FROM messages WHERE is_read = 0').get().n,
    services: booking.allServices,
    flash: clean(req.query.zprava, 200),
    smtp: mailer.smtpConfigured,
  });
});

app.post('/admin/rezervace', requireAdmin, (req, res) => {
  const values = {
    serviceId: clean(req.body.serviceId, 50),
    date: clean(req.body.date, 10),
    time: clean(req.body.time, 5),
    name: clean(req.body.name, 100),
    phone: clean(req.body.phone, 30) || '-',
    email: clean(req.body.email, 150),
    note: clean(req.body.note, 500),
  };
  let msg;
  try {
    if (!values.name) throw new booking.BookingError('Vyplňte jméno.');
    booking.createBooking(values, { admin: true, source: 'admin' });
    msg = 'Rezervace byla přidána.';
  } catch (err) {
    if (!(err instanceof booking.BookingError)) throw err;
    msg = `Chyba: ${err.message}`;
  }
  res.redirect(`/admin?zprava=${encodeURIComponent(msg)}`);
});

app.post('/admin/rezervace/:id/zrusit', requireAdmin, (req, res) => {
  booking.cancelBooking(Number(req.params.id));
  res.redirect(`/admin?zprava=${encodeURIComponent('Rezervace byla zrušena.')}`);
});

app.post('/admin/blokace', requireAdmin, (req, res) => {
  const from = clean(req.body.from, 10);
  const to = clean(req.body.to, 10) || from;
  const reason = clean(req.body.reason, 100);
  if (!t.isValidDate(from) || !t.isValidDate(to) || to < from) {
    return res.redirect(`/admin?zprava=${encodeURIComponent('Chyba: neplatné datum.')}`);
  }
  const insert = db.prepare('INSERT OR REPLACE INTO blocked_days (date, reason) VALUES (?, ?)');
  let count = 0;
  for (let d = from; d <= to && count < 366; d = t.addDays(d, 1), count++) insert.run(d, reason || null);
  res.redirect(`/admin?zprava=${encodeURIComponent(`Zablokováno dní: ${count}. Existující rezervace v těchto dnech zůstávají – případně je zrušte.`)}`);
});

app.post('/admin/blokace/:date/smazat', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM blocked_days WHERE date = ?').run(req.params.date);
  res.redirect('/admin');
});

app.get('/admin/zpravy', requireAdmin, (req, res) => {
  const messages = db.prepare('SELECT * FROM messages ORDER BY created_at DESC LIMIT 200').all();
  adminView(res, 'zpravy', { messages });
});

app.post('/admin/zpravy/precteno', requireAdmin, (req, res) => {
  db.prepare('UPDATE messages SET is_read = 1').run();
  res.redirect('/admin/zpravy');
});

// ---------------------------------------------------------------------

app.use((req, res) => {
  res.status(404).render('message', {
    title: 'Stránka nenalezena',
    heading: 'Tahle stránka tu není',
    text: 'Možná byla přesunuta, nebo je v adrese překlep.',
  });
});

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error(err);
  res.status(500).render('message', {
    title: 'Chyba',
    heading: 'Něco se pokazilo',
    text: `Omlouváme se, zkuste to prosím znovu, nebo nám zavolejte na ${salon.contact.phone}.`,
  });
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`${salon.name} běží na ${BASE_URL}`));
}

module.exports = app;
