// Obsah webu: výchozí hodnoty z config/salon.js, přepsané tím, co se uložilo v administraci.
const db = require('./db');
const defaults = require('../config/salon');

let cache = null;

function stored() {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'content'").get();
  return row ? JSON.parse(row.value) : {};
}

function get() {
  if (!cache) cache = { ...structuredClone(defaults), ...stored() };
  return cache;
}

/** Uloží jednu nebo více sekcí obsahu (přepíše je celé). */
function save(patch) {
  const value = JSON.stringify({ ...stored(), ...patch });
  db.prepare(`
    INSERT INTO settings (key, value) VALUES ('content', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(value);
  cache = null;
}

function allServices() {
  return get().serviceCategories.flatMap((c) => c.services);
}

module.exports = { get, save, allServices };
