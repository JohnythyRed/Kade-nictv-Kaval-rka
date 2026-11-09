const nodemailer = require('nodemailer');
const content = require('./content');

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

const salon = () => content.get();
const salonEmail = () => salon().contact.email;
const from = () => process.env.MAIL_FROM || `"${salon().name}" <${salonEmail()}>`;

async function send({ to, subject, text, replyTo, icalEvent }) {
  try {
    const info = await transport.sendMail({ from: from(), to, subject, text, replyTo, icalEvent });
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

function signature() {
  const s = salon();
  return `${s.name}\n${s.contact.street}, ${s.contact.city}\nTel.: ${s.contact.phone}`;
}

function sendBookingConfirmation(b, baseUrl, ics) {
  if (!b.email) return null;
  return send({
    to: b.email,
    subject: `Potvrzení rezervace – ${b.dateText} v ${b.startText}`,
    text: `Dobrý den, ${b.name},

děkujeme za rezervaci. Těšíme se na vás!

${bookingDetails(b)}

Termín si můžete uložit do kalendáře (příloha tohoto e-mailu).
Den předem vám ještě pošleme připomínku.

Pokud se nemůžete dostavit, zrušte prosím termín nejpozději ${salon().booking.cancelUntilHours} hodin předem:
${baseUrl}/rezervace/zrusit/${b.token}

S pozdravem
${signature()}`,
    icalEvent: ics ? { filename: 'rezervace.ics', method: 'PUBLISH', content: ics } : undefined,
  });
}

function sendReminder(b, baseUrl) {
  return send({
    to: b.email,
    subject: `Připomínka: zítra v ${b.startText} – ${salon().name}`,
    text: `Dobrý den, ${b.name},

připomínáme vaši zítřejší rezervaci:

Služba:  ${b.service_name}
Termín:  ${b.dateText}, ${b.timeText}

Pokud se nemůžete dostavit, dejte nám prosím vědět co nejdříve – zavolejte nebo použijte odkaz:
${baseUrl}/rezervace/zrusit/${b.token}

Těšíme se na vás!
${signature()}`,
  });
}

function sendBookingNotice(b) {
  return send({
    to: salonEmail(),
    replyTo: b.email || undefined,
    subject: `Nová rezervace: ${b.dateText} ${b.startText} – ${b.name}`,
    text: `Nová rezervace z webu:\n\n${bookingDetails(b)}`,
  });
}

function sendCancellationNotice(b) {
  return send({
    to: salonEmail(),
    subject: `Zrušená rezervace: ${b.dateText} ${b.startText} – ${b.name}`,
    text: `Zákaznice zrušila rezervaci:\n\n${bookingDetails(b)}`,
  });
}

function sendContactMessage(m) {
  return send({
    to: salonEmail(),
    replyTo: m.email,
    subject: `Zpráva z webu od ${m.name}`,
    text: `Jméno: ${m.name}\nE-mail: ${m.email}\nTelefon: ${m.phone || '-'}\n\n${m.message}`,
  });
}

const deliveryText = (v) => (v.delivery === 'email' ? 'poslat e-mailem' : 'vyzvednout v salonu');

function voucherDetails(v) {
  return [
    `Kód objednávky: ${v.code}`,
    `Hodnota: ${v.amount.toLocaleString('cs-CZ')} Kč`,
    v.recipient ? `Pro: ${v.recipient}` : null,
    v.dedication ? `Věnování: ${v.dedication}` : null,
    `Předání: ${deliveryText(v)}`,
  ].filter(Boolean).join('\n');
}

function sendVoucherOrder(v) {
  return Promise.all([
    send({
      to: v.buyer_email,
      subject: `Objednávka dárkového poukazu ${v.code}`,
      text: `Dobrý den, ${v.buyer_name},

děkujeme za objednávku dárkového poukazu. Brzy se vám ozveme ohledně platby.

${voucherDetails(v)}

S pozdravem
${signature()}`,
    }),
    send({
      to: salonEmail(),
      replyTo: v.buyer_email,
      subject: `Nová objednávka poukazu: ${v.amount} Kč – ${v.buyer_name}`,
      text: `${voucherDetails(v)}\n\nObjednává: ${v.buyer_name}\nE-mail: ${v.buyer_email}\nTelefon: ${v.buyer_phone}${v.note ? `\nPoznámka: ${v.note}` : ''}`,
    }),
  ]);
}

module.exports = {
  sendBookingConfirmation, sendBookingNotice, sendCancellationNotice, sendContactMessage,
  sendReminder, sendVoucherOrder, smtpConfigured,
};
