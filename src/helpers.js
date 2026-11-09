const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const isPhone = (v) => /^[+\d][\d\s]{7,16}$/.test(v);

/** qs vrací pole, nebo objekt s číselnými klíči (u vysokých indexů) – sjednotit na pole. */
const toArray = (v) => {
  if (!v) return [];
  return Array.isArray(v) ? v : Object.values(v);
};

const slugify = (s) => String(s).toLowerCase()
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  .slice(0, 40) || 'sluzba';

// Jednoduché omezení počtu odeslání formulářů z jedné IP.
const hits = new Map();
setInterval(() => hits.clear(), 60 * 60 * 1000).unref();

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

module.exports = { clean, isEmail, isPhone, toArray, slugify, rateLimit };
