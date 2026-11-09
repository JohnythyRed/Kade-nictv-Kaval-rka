const nodemailer = require('nodemailer');
const salon = require('../config/salon');

// Bez nastaveného SMTP se e-maily jen vypíší do konzole (vývojový režim).
const smtpConfigured = !!process.env.SMTP_HOST;

const transport = smtpConfigured
  ? nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  })
  : nodemailer.createTransport({ jsonTransport: true });

const from = process.env.MAIL_FROM || `"${salon.name}" <${salon.contact.email}>`;

async function send({ to, subject, text, replyTo }) {
  try {
    const info = await transport.sendMail({ from, to, subject, text, replyTo });
    if (!smtpConfigured) {
      console.log(`\n[e-mail – testovací režim] Komu: ${to}\nPředmět: ${subject}\n${text}\n`);
    }
    return info;
  } catch (err) {
    // Selhání e-mailu nesmí shodit rezervaci – jen zalogovat.
    console.error('Odeslání e-mailu selhalo:', err.message);
    return null;
  }
}

function bookingDetails(b) {
  return [
    `Služba:  ${b.service_name}`,
    `Termín:  ${b.dateText}, ${b.timeText}`,
    `Jméno:   ${b.name}`,
    `Telefon: ${b.phone}`,
    b.email ? `E-mail:  ${b.email}` : null,
    b.note ? `Poznámka: ${b.note}` : null,
  ].filter(Boolean).join('\n');
}

function sendBookingConfirmation(b, baseUrl) {
  if (!b.email) return null;
  const c = salon.contact;
  return send({
    to: b.email,
    subject: `Potvrzení rezervace – ${b.dateText} v ${b.startText}`,
    text: `Dobrý den, ${b.name},

děkujeme za rezervaci v ${salon.name}. Těšíme se na vás!

${bookingDetails(b)}

Adresa: ${c.street}, ${c.city}
Telefon: ${c.phone}

Pokud se nemůžete dostavit, zrušte prosím termín nejpozději ${salon.booking.cancelUntilHours} hodin předem:
${baseUrl}/rezervace/zrusit/${b.token}

S pozdravem
${salon.name}`,
  });
}

function sendBookingNotice(b) {
  return send({
    to: salon.contact.email,
    replyTo: b.email || undefined,
    subject: `Nová rezervace: ${b.dateText} ${b.startText} – ${b.name}`,
    text: `Nová rezervace z webu:\n\n${bookingDetails(b)}`,
  });
}

function sendCancellationNotice(b) {
  return send({
    to: salon.contact.email,
    subject: `Zrušená rezervace: ${b.dateText} ${b.startText} – ${b.name}`,
    text: `Zákazník zrušil rezervaci:\n\n${bookingDetails(b)}`,
  });
}

function sendContactMessage(m) {
  return send({
    to: salon.contact.email,
    replyTo: m.email,
    subject: `Zpráva z webu od ${m.name}`,
    text: `Jméno: ${m.name}\nE-mail: ${m.email}\nTelefon: ${m.phone || '-'}\n\n${m.message}`,
  });
}

module.exports = {
  sendBookingConfirmation, sendBookingNotice, sendCancellationNotice, sendContactMessage,
  smtpConfigured,
};
