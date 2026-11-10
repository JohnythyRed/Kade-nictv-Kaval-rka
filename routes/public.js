const crypto = require('node:crypto');
const express = require('express');

const content = require('../src/content');
const db = require('../src/db');
const booking = require('../src/booking');
const mailer = require('../src/mailer');
const t = require('../src/time');
const { clean, isEmail, isPhone, toArray, rateLimit } = require('../src/helpers');

// Více zaškrtnutých služeb se spojí do jednoho klíče „id1,id2“.
const serviceKey = (v) => toArray(Array.isArray(v) ? v : String(v || '').split(',')).map((x) => clean(x, 50)).filter(Boolean).join(',');

const router = express.Router();
const base = (req) => req.app.get('baseUrl');

// ---------------------------------------------------------------------
//  Stránky
// ---------------------------------------------------------------------

router.get('/', (req, res) => res.render('index', {
  title: null,
  description: 'Dámské kadeřnictví v Praze 5 – Košířích u zastávky Kavalírka. Střihy, barvení, melíry, balayage a společenské účesy. Rezervujte si termín online.',
}));

router.get('/sluzby', (req, res) => res.render('sluzby', {
  title: 'Služby a ceník',
  description: 'Ceník dámských střihů, barvení, melírů, balayage a společenských účesů v Kadeřnictví Kavalírka, Praha 5.',
}));

router.get('/galerie', (req, res) => res.render('galerie', {
  title: 'Galerie',
  description: 'Ukázky střihů, barvení a proměn před a po z Kadeřnictví Kavalírka.',
}));

router.get('/o-nas', (req, res) => res.render('o-nas', {
  title: 'O nás',
  description: 'Malý salon s osobním přístupem v pražských Košířích. Přečtěte si, co o nás říkají zákaznice.',
}));

router.get('/caste-dotazy', (req, res) => res.render('faq', {
  title: 'Časté dotazy',
  description: 'Odpovědi na časté dotazy – příprava na barvení, rušení rezervací, platby a doprava do Kadeřnictví Kavalírka.',
}));

router.get('/ochrana-osobnich-udaju', (req, res) => res.render('gdpr', { title: 'Ochrana osobních údajů' }));

// ---------------------------------------------------------------------
//  Kontakt
// ---------------------------------------------------------------------

const contactPage = (res, data, status = 200) => res.status(status).render('kontakt', {
  title: 'Kontakt',
  description: 'Kadeřnictví Kavalírka, Musílkova 967/2, Praha 5 – Košíře. Otevírací doba, telefon a kontaktní formulář.',
  errors: [], values: {}, sent: false, ...data,
});

router.get('/kontakt', (req, res) => contactPage(res, { sent: req.query.odeslano === '1' }));

router.post('/kontakt', rateLimit(5, 60 * 60 * 1000), async (req, res) => {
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
  if (errors.length) return contactPage(res, { errors, values }, 400);

  db.prepare('INSERT INTO messages (name, email, phone, message) VALUES (?, ?, ?, ?)')
    .run(values.name, values.email, values.phone || null, values.message);
  await mailer.sendContactMessage(values);
  res.redirect('/kontakt?odeslano=1');
});

// ---------------------------------------------------------------------
//  Rezervace
// ---------------------------------------------------------------------

const bookingPage = (res, data, status = 200) => res.status(status).render('rezervace', {
  title: 'Rezervace termínu',
  description: 'Objednejte se online do Kadeřnictví Kavalírka – vyberte službu, den a čas, potvrzení přijde e-mailem.',
  errors: [], ...data,
});

router.get('/rezervace', (req, res) => bookingPage(res, { values: { serviceId: serviceKey(req.query.sluzba) } }));

router.get('/api/dny', (req, res) => {
  if (!booking.getService(req.query.sluzba)) return res.status(400).json({ error: 'Neznámá služba' });
  res.json({ today: t.nowLocal().date, days: booking.availableDays(req.query.sluzba) });
});

router.get('/api/terminy', (req, res) => {
  const service = booking.getService(req.query.sluzba);
  const slots = booking.availableSlots(req.query.sluzba, req.query.datum).map(t.fromMinutes);
  res.json({ slots, duration: service ? service.duration : 0 });
});

router.post('/rezervace', rateLimit(10, 60 * 60 * 1000), async (req, res) => {
  const values = {
    serviceId: serviceKey(req.body.serviceId),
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
        mailer.sendBookingConfirmation(created, base(req), booking.toIcs(created)),
        mailer.sendBookingNotice(created),
      ]);
      return res.redirect(`/rezervace/hotovo/${created.token}`);
    } catch (err) {
      if (!(err instanceof booking.BookingError)) throw err;
      errors.push(err.message);
    }
  }
  bookingPage(res, { errors, values }, 400);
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

router.get('/rezervace/hotovo/:token', (req, res) => {
  const b = findByToken(req, res);
  if (b) res.render('rezervace-hotovo', { title: 'Rezervace potvrzena', b, googleUrl: booking.googleCalendarUrl(b) });
});

router.get('/rezervace/kalendar/:token', (req, res) => {
  const b = findByToken(req, res);
  if (!b) return;
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="rezervace-kavalirka.ics"');
  res.send(booking.toIcs(b));
});

router.get('/rezervace/zrusit/:token', (req, res) => {
  const b = findByToken(req, res);
  if (b) res.render('rezervace-zrusit', { title: 'Zrušení rezervace', b, canCancel: booking.canCustomerCancel(b), done: false });
});

router.post('/rezervace/zrusit/:token', async (req, res) => {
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
//  Dárkové poukazy
// ---------------------------------------------------------------------

const voucherPage = (res, data, status = 200) => res.status(status).render('poukazy', {
  title: 'Dárkové poukazy',
  description: 'Darujte krásu – dárkový poukaz do Kadeřnictví Kavalírka na libovolnou částku. Objednávka online.',
  errors: [], values: {}, ...data,
});

router.get('/poukazy', (req, res) => voucherPage(res));

function voucherCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = () => Array.from(crypto.randomBytes(4), (b) => alphabet[b % alphabet.length]).join('');
  return `KAV-${part()}-${part()}`;
}

router.post('/poukazy', rateLimit(5, 60 * 60 * 1000), async (req, res) => {
  const cfg = content.get().vouchers;
  const values = {
    amount: clean(req.body.amount, 10),
    customAmount: clean(req.body.customAmount, 10),
    recipient: clean(req.body.recipient, 80),
    dedication: clean(req.body.dedication, 160),
    delivery: req.body.delivery === 'email' ? 'email' : 'salon',
    name: clean(req.body.name, 100),
    email: clean(req.body.email, 150),
    phone: clean(req.body.phone, 30),
    note: clean(req.body.note, 500),
  };
  const amount = values.amount === 'custom' ? parseInt(values.customAmount, 10) : parseInt(values.amount, 10);
  const errors = [];
  if (req.body.website) errors.push('Formulář se nepodařilo odeslat.');
  if (!Number.isFinite(amount) || amount < cfg.minCustom || amount > 50000) {
    errors.push(`Zvolte hodnotu poukazu (nejméně ${cfg.minCustom} Kč).`);
  }
  if (!values.name) errors.push('Vyplňte prosím své jméno.');
  if (!isEmail(values.email)) errors.push('Zadejte platný e-mail.');
  if (!isPhone(values.phone)) errors.push('Zadejte platné telefonní číslo.');
  if (!req.body.consent) errors.push('Potvrďte prosím souhlas se zpracováním údajů.');
  if (errors.length) return voucherPage(res, { errors, values }, 400);

  const code = voucherCode();
  db.prepare(`
    INSERT INTO voucher_orders (code, amount, recipient, dedication, delivery, buyer_name, buyer_email, buyer_phone, note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(code, amount, values.recipient || null, values.dedication || null, values.delivery,
    values.name, values.email, values.phone, values.note || null);
  const order = db.prepare('SELECT * FROM voucher_orders WHERE code = ?').get(code);
  await mailer.sendVoucherOrder(order);
  res.redirect(`/poukazy/dekujeme/${code}`);
});

router.get('/poukazy/dekujeme/:code', (req, res, next) => {
  const order = db.prepare('SELECT * FROM voucher_orders WHERE code = ?').get(String(req.params.code));
  if (!order) return next();
  res.render('poukazy-hotovo', { title: 'Děkujeme za objednávku', order });
});

// ---------------------------------------------------------------------
//  SEO
// ---------------------------------------------------------------------

router.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nDisallow: /rezervace/hotovo/\nDisallow: /rezervace/zrusit/\nDisallow: /api/\n\nSitemap: ${base(req)}/sitemap.xml\n`);
});

router.get('/sitemap.xml', (req, res) => {
  const pages = ['/', '/sluzby', '/rezervace', '/galerie', '/o-nas', '/poukazy', '/caste-dotazy', '/kontakt', '/ochrana-osobnich-udaju'];
  const urls = pages.map((p) => `  <url><loc>${base(req)}${p}</loc><priority>${p === '/' ? '1.0' : '0.7'}</priority></url>`).join('\n');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
});

module.exports = router;
