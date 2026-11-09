(() => {
  const form = document.getElementById('booking-form');
  if (!form || !window.Drum) return;

  const $ = (id) => document.getElementById(id);
  const stepDate = $('step-date');
  const stepContact = $('step-contact');
  const stepsBar = $('steps-bar');
  const calTitle = form.querySelector('.cal-title');
  const calGrid = form.querySelector('.cal-grid');
  const navBtns = form.querySelectorAll('.cal-nav');
  const hint = form.querySelector('.step-hint');
  const inputDate = $('input-date');
  const inputTime = $('input-time');
  const summary = $('summary');
  const drumEmpty = $('drum-empty');
  const drumTime = $('drum-time');
  const drumRange = $('drum-range');

  const MONTHS = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
  const DOW = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
  const DAYS_LONG = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];

  let days = {};
  let today = null;
  let viewYear;
  let viewMonth;
  let slots = [];
  let duration = 0;
  let hour = null;
  let minute = null;
  let preselectDate = form.dataset.date || '';
  let preselectTime = form.dataset.time || '';

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
  const parse = (s) => s.split('-').map(Number);
  const service = () => form.querySelector('input[name="serviceId"]:checked');
  const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
  const fromMin = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const isMobile = () => window.innerWidth < 900;
  const scrollTo = (el) => { if (isMobile()) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  function formatDate(s) {
    const [y, m, d] = parse(s);
    return `${DAYS_LONG[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d}. ${m}. ${y}`;
  }

  function setStage(stage) {
    stepsBar.querySelectorAll('li').forEach((li, i) => {
      li.classList.toggle('done', i < stage);
      li.classList.toggle('current', i === stage);
    });
    stepsBar.style.setProperty('--step-progress', stage / 3);
  }

  // ---------- Válce ----------
  const hourDrum = new Drum($('drum-hour'), { onChange: (h) => { hour = h; refreshMinutes(); } });
  const minuteDrum = new Drum($('drum-minute'), { onChange: (m) => { minute = m; updateTime(); } });

  function refreshMinutes() {
    minuteDrum.setDisabled((it) => !slots.includes(`${hour}:${it.value}`));
    updateTime();
  }

  function updateTime() {
    const time = hour && minute ? `${hour}:${minute}` : '';
    if (!time || !slots.includes(time)) return;
    inputTime.value = time;
    drumTime.textContent = time;
    drumRange.textContent = `do ${fromMin(toMin(time) + duration)} · ${duration} min`;
    const name = service().closest('.svc-option').querySelector('.svc-name').textContent;
    summary.textContent = `${name} · ${formatDate(inputDate.value)} v ${time}`;
    summary.hidden = false;
    stepContact.disabled = false;
    setStage(3);
  }

  function showSlots() {
    if (!slots.length) {
      drumEmpty.textContent = 'Tento den už je bohužel obsazený. Vyberte prosím jiný.';
      drumEmpty.hidden = false;
      return;
    }
    drumEmpty.hidden = true;
    const hours = [...new Set(slots.map((s) => s.slice(0, 2)))];
    const minutes = [...new Set(slots.map((s) => s.slice(3)))].sort();
    const want = preselectTime && slots.includes(preselectTime) ? preselectTime : slots[0];
    preselectTime = '';
    hour = null;
    minute = null;
    minuteDrum.setItems(minutes.map((m) => ({ value: m, label: m })), want.slice(3));
    hourDrum.setItems(hours.map((h) => ({ value: h, label: h })), want.slice(0, 2));
  }

  // ---------- Kalendář ----------
  async function loadDays() {
    const svc = service();
    if (!svc) return;
    stepDate.disabled = false;
    setStage(1);
    hint.textContent = 'Načítám volné dny…';
    resetDate();
    try {
      const res = await fetch(`/api/dny?sluzba=${encodeURIComponent(svc.value)}`);
      const data = await res.json();
      days = data.days;
      today = data.today;
    } catch {
      hint.textContent = 'Nepodařilo se načíst termíny. Zkuste obnovit stránku.';
      return;
    }
    const firstFree = Object.keys(days).find((d) => days[d]);
    const anchor = (preselectDate && days[preselectDate]) ? preselectDate : (firstFree || today);
    [viewYear, viewMonth] = parse(anchor);
    viewMonth -= 1;
    hint.textContent = firstFree ? 'Dny se zlatou tečkou mají volné termíny.' : 'V nejbližší době bohužel nejsou volné termíny. Zavolejte nám prosím.';
    renderCalendar();
    if (preselectDate && days[preselectDate]) selectDate(preselectDate);
    preselectDate = '';
  }

  function renderCalendar(dir) {
    calTitle.textContent = `${MONTHS[viewMonth]} ${viewYear}`;
    calGrid.innerHTML = '';
    calGrid.classList.remove('slide-l', 'slide-r');
    if (dir) { void calGrid.offsetWidth; calGrid.classList.add(dir < 0 ? 'slide-l' : 'slide-r'); }
    DOW.forEach((d) => {
      const el = document.createElement('div');
      el.className = 'cal-dow';
      el.textContent = d;
      calGrid.appendChild(el);
    });
    const first = new Date(Date.UTC(viewYear, viewMonth, 1));
    const offset = (first.getUTCDay() + 6) % 7;
    const count = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    for (let i = 0; i < offset; i++) calGrid.appendChild(document.createElement('div'));
    for (let d = 1; d <= count; d++) {
      const date = iso(viewYear, viewMonth, d);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-day';
      btn.textContent = d;
      btn.dataset.date = date;
      if (date === today) btn.classList.add('today');
      if (days[date]) {
        btn.classList.add('available');
        btn.setAttribute('aria-label', formatDate(date));
        btn.addEventListener('click', () => selectDate(date));
      } else {
        btn.disabled = true;
      }
      if (date === inputDate.value) btn.classList.add('selected');
      calGrid.appendChild(btn);
    }
    const keys = Object.keys(days);
    const monthKey = `${viewYear}-${pad(viewMonth + 1)}`;
    navBtns[0].disabled = !keys.length || keys[0].slice(0, 7) >= monthKey;
    navBtns[1].disabled = !keys.length || keys[keys.length - 1].slice(0, 7) <= monthKey;
  }

  navBtns.forEach((b) => b.addEventListener('click', () => {
    const dir = Number(b.dataset.dir);
    viewMonth += dir;
    if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
    if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
    renderCalendar(dir);
  }));

  function resetDate() {
    inputDate.value = '';
    inputTime.value = '';
    slots = [];
    stepContact.disabled = true;
    summary.hidden = true;
    drumTime.textContent = '--:--';
    drumRange.textContent = '';
    drumEmpty.textContent = 'Nejdříve vyberte den v kalendáři.';
    drumEmpty.hidden = false;
  }

  async function selectDate(date) {
    inputDate.value = date;
    inputTime.value = '';
    stepContact.disabled = true;
    calGrid.querySelectorAll('.cal-day').forEach((b) => b.classList.toggle('selected', b.dataset.date === date));
    setStage(2);
    drumEmpty.textContent = 'Načítám volné časy…';
    drumEmpty.hidden = false;
    const res = await fetch(`/api/terminy?sluzba=${encodeURIComponent(service().value)}&datum=${date}`);
    const data = await res.json();
    slots = data.slots;
    duration = data.duration;
    showSlots();
    scrollTo($('step-time'));
  }

  form.querySelectorAll('input[name="serviceId"]').forEach((r) => r.addEventListener('change', () => {
    preselectDate = inputDate.value;
    preselectTime = inputTime.value;
    loadDays();
    scrollTo(stepDate);
  }));

  form.addEventListener('submit', (e) => {
    if (!inputDate.value || !inputTime.value) {
      e.preventDefault();
      alert('Vyberte prosím den a čas.');
    }
  });

  if (service()) loadDays();
})();
