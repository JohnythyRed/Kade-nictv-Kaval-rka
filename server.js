const path = require('node:path');
const express = require('express');

const content = require('./src/content');
const db = require('./src/db');
const booking = require('./src/booking');
const mailer = require('./src/mailer');
const t = require('./src/time');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const isProd = process.env.NODE_ENV === 'production';

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', 1);
app.set('baseUrl', BASE_URL);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

app.use(express.urlencoded({ extended: true, limit: '200kb', parameterLimit: 5000 }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: isProd ? '7d' : 0 }));
app.use('/uploads', express.static(db.uploadDir, { maxAge: isProd ? '30d' : 0 }));

app.use((req, res, next) => {
  res.locals.salon = content.get();
  res.locals.t = t;
  res.locals.path = req.path;
  res.locals.baseUrl = BASE_URL;
  res.locals.description = null;
  res.locals.formatPrice = (s) => `${s.priceFrom ? 'od ' : ''}${Number(s.price).toLocaleString('cs-CZ')} Kč`;
  res.locals.formatDuration = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
  next();
});

app.use(require('./routes/public'));
app.use('/admin', require('./routes/admin'));

app.use((req, res) => {
  res.status(404).render('message', {
    title: 'Stránka nenalezena',
    heading: 'Tahle stránka tu není',
    text: 'Možná byla přesunuta, nebo je v adrese překlep.',
  });
});

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error(err);
  res.status(err.status || 500).render('message', {
    title: 'Chyba',
    heading: 'Něco se pokazilo',
    text: err.expose ? err.message : `Omlouváme se, zkuste to prosím znovu, nebo nám zavolejte na ${content.get().contact.phone}.`,
  });
});

// Připomínky e-mailem cca 24 h před termínem (kontrola každých 10 minut).
async function sendReminders() {
  for (const b of booking.dueReminders()) {
    booking.markReminded(b.id);
    await mailer.sendReminder(booking.describe(b), BASE_URL);
  }
}

if (require.main === module) {
  if (!process.env.ADMIN_PASSWORD) {
    console.warn('⚠️  ADMIN_PASSWORD není nastaveno – administrace používá výchozí heslo "admin".');
  }
  setInterval(() => sendReminders().catch(console.error), 10 * 60 * 1000).unref();
  sendReminders().catch(console.error);
  app.listen(PORT, () => console.log(`${content.get().name} běží na ${BASE_URL}`));
}

module.exports = app;
