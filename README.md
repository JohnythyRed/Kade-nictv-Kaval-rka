# Kadeřnictví Kavalírka – web

Web dámského kadeřnictví v Praze 5 – Košířích s online rezervacemi, kontaktním formulářem a administrací.

## Stránky

| Adresa | Obsah |
|---|---|
| `/` | Úvod |
| `/sluzby` | Služby a ceník |
| `/galerie` | Galerie |
| `/o-nas` | O nás a recenze |
| `/kontakt` | Kontakt, mapa, otevírací doba a formulář |
| `/rezervace` | Online rezervace (služba → den → čas → údaje) |
| `/admin` | Administrace (rezervace, zprávy, blokace dnů) |

## Spuštění

Potřeba je Node.js 22.13 nebo novější (používá vestavěnou SQLite, takže není potřeba žádná externí databáze).

```bash
npm install
cp .env.example .env   # a upravte hodnoty
npm start              # http://localhost:3000
```

Pro vývoj s automatickým restartem: `npm run dev`.

Bez nastaveného `ADMIN_PASSWORD` je heslo do administrace `admin`. **Na ostrém webu ho vždy nastavte.**

## Úprava obsahu

Všechny údaje (kontakty, otevírací doba, ceník, texty, recenze, galerie) jsou v souboru
[`config/salon.js`](config/salon.js). Po úpravě restartujte server.

- **Ceník:** každá služba má `duration` (délku v minutách). Podle ní se počítají volné termíny.
- **Galerie:** fotky nahrajte do `public/img/galerie/` a přidejte je do pole `gallery`.

## Jak funguje rezervace

- Volné časy se počítají z otevírací doby, délky služby a existujících rezervací (po 15 minutách).
- Rezervovat lze nejdříve 2 hodiny a nejpozději 60 dní dopředu. Hodnoty lze změnit v `config/salon.js` → `booking`.
- Rezervace se potvrdí okamžitě. Zákazník dostane e-mail s odkazem na zrušení (lze nejpozději 12 hodin předem) a salon dostane upozornění.
- V administraci lze přidat telefonickou rezervaci, zrušit rezervaci a zablokovat dny (dovolená, nemoc).

## E-maily

Bez nastaveného `SMTP_HOST` se e-maily neodesílají, jen se vypíšou do konzole. Pro ostrý provoz vyplňte SMTP údaje v `.env`
(např. Seznam: `smtp.seznam.cz`, port 465, `SMTP_SECURE=true`; Gmail: `smtp.gmail.com` s heslem pro aplikace).

## Nasazení

Aplikace potřebuje hosting, kde běží Node.js server a kde zůstávají soubory (kvůli databázi), například VPS,
Render s perzistentním diskem nebo Railway s volume. Cestu k databázi nastavíte proměnnou `DB_PATH`.
Nastavte také `BASE_URL` (kvůli odkazům v e-mailech) a `NODE_ENV=production`.
