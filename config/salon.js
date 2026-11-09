// =====================================================================
//  VÝCHOZÍ OBSAH WEBU
//  Tyto hodnoty se použijí při prvním spuštění. Poté lze obsah upravovat
//  přímo v administraci (/admin/obsah) – uložené změny mají přednost.
// =====================================================================

module.exports = {
  name: 'Kadeřnictví Kavalírka',
  tagline: 'Dámské kadeřnictví v srdci Košíř',

  contact: {
    street: 'Musílkova 967/2',
    city: '150 00 Praha 5 – Košíře',
    phone: '776 568 455',
    phoneHref: '+420776568455',
    // E-mail salonu – kam chodí rezervace a zprávy z formuláře.
    // Lze přepsat proměnnou prostředí SALON_EMAIL.
    email: process.env.SALON_EMAIL || 'info@kadernictvi-kavalirka.cz',
    mapQuery: 'Kadeřnictví Kavalírka, Musílkova 967/2, Praha 5',
    social: {
      instagram: '', // např. 'https://instagram.com/...'
      facebook: '',
    },
  },

  // Otevírací doba: 0 = neděle, 1 = pondělí, ... 6 = sobota. null = zavřeno.
  openingHours: {
    1: { open: '08:00', close: '18:00' },
    2: { open: '08:00', close: '18:00' },
    3: { open: '08:00', close: '18:00' },
    4: { open: '08:00', close: '18:00' },
    5: { open: '08:00', close: '18:00' },
    6: null,
    0: null,
  },

  booking: {
    slotStepMinutes: 30,   // po kolika minutách se nabízejí začátky termínů
    minLeadHours: 2,       // nejdříve kolik hodin dopředu lze rezervovat
    maxDaysAhead: 60,      // jak daleko dopředu lze rezervovat
    cancelUntilHours: 12,  // do kolika hodin před termínem může zákazník sám zrušit
  },

  // ⚠️ UKÁZKOVÝ CENÍK – nahraďte skutečnými službami, cenami a délkami.
  // `duration` = délka v minutách (podle ní se počítají volné termíny).
  serviceCategories: [
    {
      name: 'Střih a styling',
      services: [
        { id: 'strih-kratke', name: 'Střih – krátké vlasy', price: 450, duration: 45 },
        { id: 'strih-stredni', name: 'Střih – polodlouhé vlasy', price: 550, duration: 60 },
        { id: 'strih-dlouhe', name: 'Střih – dlouhé vlasy', price: 650, duration: 60 },
        { id: 'foukana', name: 'Mytí a foukaná', price: 350, duration: 45 },
        { id: 'zastrizeni', name: 'Zastřižení konečků', price: 300, duration: 30 },
      ],
    },
    {
      name: 'Barvení',
      services: [
        { id: 'barveni-odrost', name: 'Barvení odrostů', price: 900, duration: 90 },
        { id: 'barveni-cele', name: 'Barvení celých vlasů', price: 1200, duration: 120, priceFrom: true },
        { id: 'melir', name: 'Melír', price: 1400, duration: 150, priceFrom: true },
        { id: 'balayage', name: 'Balayage', price: 2200, duration: 180, priceFrom: true },
        { id: 'toner', name: 'Tónování', price: 600, duration: 45 },
      ],
    },
    {
      name: 'Společenské účesy a péče',
      services: [
        { id: 'ucesy', name: 'Společenský účes', price: 800, duration: 60, priceFrom: true },
        { id: 'svatebni', name: 'Svatební účes (vč. zkoušky)', price: 2000, duration: 120, priceFrom: true },
        { id: 'regenerace', name: 'Regenerační kúra', price: 400, duration: 30 },
      ],
    },
  ],

  rating: {
    value: 4.7,
    count: 87,
    url: 'https://www.google.com/maps/search/?api=1&query=Kade%C5%99nictv%C3%AD+Kaval%C3%ADrka+Mus%C3%ADlkova+967%2F2',
  },

  // Recenze – doplňte skutečné recenze (např. z Google).
  reviews: [
    {
      author: 'Magda Rohová',
      stars: 5,
      text: 'Paní je moc milá a pracovitá, a má krásné ceny. Vřele doporučuji!',
    },
  ],

  about: {
    // ⚠️ UKÁZKOVÝ TEXT – nahraďte skutečným příběhem salonu.
    paragraphs: [
      'Kadeřnictví Kavalírka je malý útulný salon v pražských Košířích, kousek od zastávky Kavalírka. Pracuji tu sama, takže se vám po celou dobu návštěvy věnuji jen já – bez spěchu a bez fronty.',
      'Ke každé zákaznici přistupuji individuálně: nejdřív si v klidu promluvíme o tom, co si přejete, a pak navrhnu střih nebo barvu, která vám bude slušet a bude se snadno udržovat i doma.',
      'Pracuji s kvalitní profesionální kosmetikou a ceny držím férové. Těším se na vaši návštěvu.',
    ],
    highlights: [
      { title: 'Osobní přístup', text: 'Jedna kadeřnice, plná pozornost a čas jen pro vás.' },
      { title: 'Férové ceny', text: 'Kvalita, za kterou nemusíte platit pražské luxusní přirážky.' },
      { title: 'Snadná dostupnost', text: 'Pár kroků od tramvajové zastávky Kavalírka.' },
    ],
  },

  // Galerie – fotky se nahrávají v administraci.
  // Pokud je seznam prázdný, zobrazí se elegantní zástupné dlaždice.
  gallery: [
    // { src: '/uploads/galerie/1.jpg', alt: 'Balayage na dlouhých vlasech' },
  ],

  // Proměny před/po – dvojice fotek (nahrávají se v administraci).
  beforeAfter: [
    // { before: '/uploads/pred-po/1a.jpg', after: '/uploads/pred-po/1b.jpg', label: 'Balayage' },
  ],

  // ⚠️ UKÁZKOVÉ ODPOVĚDI – upravte podle skutečných pravidel salonu.
  faq: [
    {
      q: 'Jak se připravit na barvení?',
      a: 'Ideálně přijďte s vlasy umytými 1–2 dny předem, bez stylingových přípravků. Pokud jste v posledních měsících barvila doma nebo jinde, dejte mi prosím vědět – pomůže to vybrat správný postup.',
    },
    {
      q: 'Mohu termín zrušit nebo přesunout?',
      a: 'Ano. Rezervaci můžete zrušit přes odkaz v potvrzovacím e-mailu nejpozději 12 hodin předem. Později prosím zavolejte – rádi najdeme jiný termín.',
    },
    {
      q: 'Proč jsou u některých služeb ceny „od“?',
      a: 'Cena barvení a melíru závisí na délce a hustotě vlasů a na množství použitého materiálu. Přesnou cenu vám ráda řeknu předem při konzultaci.',
    },
    {
      q: 'Jak se k vám dostanu?',
      a: 'Salon najdete na adrese Musílkova 967/2, pár kroků od tramvajové zastávky Kavalírka. V okolí je možné parkovat na ulici.',
    },
    {
      q: 'Jaké platby přijímáte?',
      a: 'Platit můžete v hotovosti. Ostatní možnosti platby vám ráda sdělím na místě.',
    },
    {
      q: 'Prodáváte dárkové poukazy?',
      a: 'Ano! Poukaz na libovolnou částku si můžete objednat online na stránce Dárkové poukazy a vyzvednout v salonu nebo nechat poslat e-mailem.',
    },
  ],

  vouchers: {
    amounts: [500, 1000, 1500, 2000],
    minCustom: 300,
    validityMonths: 6,
    info: 'Po odeslání objednávky vás budeme kontaktovat ohledně platby. Poukaz pak vyzvednete v salonu, nebo vám ho pošleme e-mailem jako elegantní PDF k vytištění.',
  },

  // Provozovatel – zobrazuje se na stránce Ochrana osobních údajů.
  legal: {
    operator: '', // ⚠️ doplňte jméno / firmu provozovatele
    ico: '',      // ⚠️ doplňte IČO
  },
};
