# Kadeřnictví Kavalírka – web

Web dámského kadeřnictví v Praze 5 – Košířích s online rezervacemi, dárkovými poukazy a administrací.

## Co web umí

**Pro zákaznice**
- Stránky: úvod, služby a ceník, galerie (včetně posuvníku před/po), o nás a recenze, dárkové poukazy, časté dotazy, kontakt a ochrana osobních údajů.
- Online rezervace ve třech krocích: služba, den v kalendáři a čas na otočných válcích (po 30 minutách).
- Potvrzení e-mailem s přílohou `.ics`, tlačítka „Přidat do kalendáře“ (Google, Apple, Outlook) a připomínka e-mailem 24 hodin předem.
- Zákaznice může termín sama zrušit přes odkaz v e-mailu.
- Objednávka dárkového poukazu s živým náhledem karty.
- Mapa se načte až po kliknutí (kvůli GDPR) a písma jsou hostovaná přímo na webu, takže není potřeba cookie lišta.
- Pro SEO: strukturovaná data pro Google (HairSalon, FAQPage), `sitemap.xml`, `robots.txt` a náhledový obrázek pro sdílení.

**Administrace (`/admin`)**
- **Kalendář:** týdenní přehled. Kliknutím do volného místa se přidá rezervace, kliknutím na rezervaci se zobrazí detail.
- **Seznam:** rezervace po dnech, rušení rezervací a blokace dnů (dovolená).
- **Zákaznice:** karta s historií návštěv, útratou podle ceníku a poznámkami (barva, receptura…).
- **Poukazy:** objednávky, změna stavu a tisk nebo uložení poukazu jako PDF.
- **Zprávy:** zprávy z kontaktního formuláře.
- **Obsah webu:** kontakty, otevírací doba, nastavení rezervací, ceník, texty, recenze, FAQ, poukazy a nahrávání fotek do galerie i proměn před/po.

## Spuštění

Potřeba je Node.js 22.13 nebo novější (používá vestavěnou SQLite).

```bash
npm install
cp .env.example .env   # a upravte hodnoty
npm start              # http://localhost:3000
```

Pro vývoj s automatickým restartem: `npm run dev`.

Bez nastaveného `ADMIN_PASSWORD` je heslo do administrace `admin`. **Na ostrém webu ho vždy nastavte.**

## Obsah

Výchozí obsah je v [`config/salon.js`](config/salon.js). Po prvním spuštění se vše upravuje v administraci
(Obsah webu) a uložené změny mají přednost před konfiguračním souborem. Nahrané fotky se ukládají
do `data/uploads/` vedle databáze.

## E-maily

Bez nastaveného `SMTP_HOST` se e-maily neodesílají, jen se vypíšou do konzole. Pro ostrý provoz vyplňte SMTP údaje v `.env`
(např. Seznam: `smtp.seznam.cz`, port 465, `SMTP_SECURE=true`; Gmail: `smtp.gmail.com` s heslem pro aplikace).

## Nasazení

Aplikace potřebuje hosting, kde běží Node.js server a kde zůstávají soubory (kvůli databázi a fotkám), například VPS,
Render s perzistentním diskem nebo Railway s volume. Složku s daty určíte proměnnou `DB_PATH`
(fotky se ukládají do `uploads/` vedle databáze, případně podle `UPLOAD_DIR`).
Nastavte také `BASE_URL` (kvůli odkazům v e-mailech, sitemapě a náhledům) a `NODE_ENV=production`.

## Struktura

```
server.js            nastavení Express, připomínky
routes/public.js     veřejné stránky, rezervace, poukazy, SEO
routes/admin.js      administrace
src/                 databáze, obsah, rezervační logika, e-maily, čas
views/               EJS šablony
public/              CSS, JS (animace, válcový výběr času), fonty, obrázky
scripts/build-fonts.js  znovu vygeneruje lokální fonty (npm run fonts)
```
