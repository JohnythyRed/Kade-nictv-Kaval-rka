(() => {
  const form = document.getElementById('booking-form');
  if (!form) return;

  const stepDate = document.getElementById('step-date');
  const stepTime = document.getElementById('step-time');
  const stepContact = document.getElementById('step-contact');
  const calTitle = form.querySelector('.cal-title');
  const calGrid = form.querySelector('.cal-grid');
  const navBtns = form.querySelectorAll('.cal-nav');
  const slotsEl = document.getElementById('slots');
  const inputDate = document.getElementById('input-date');
  const inputTime = document.getElementById('input-time');
  const summary = document.getElementById('summary');
  const hint = stepDate.querySelector('.step-hint');

  const MONTHS = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
  const DOW = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
  const DAYS_LONG = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];

  let days = {};
  let today = null;
  let viewYear;
  let viewMonth; // 0–11
  let preselectDate = form.dataset.date || '';
  let preselectTime = form.dataset.time || '';

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
  const parse = (s) => s.split('-').map(Number);
  const service = () => form.querySelector('input[name="serviceId"]:checked');

  function formatDate(s) {
    const [y, m, d] = parse(s);
    const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return `${DAYS_LONG[wd]} ${d}. ${m}. ${y}`;
  }

  async function loadDays() {
    const svc = service();
    if (!svc) return;
    stepDate.disabled = false;
    hint.textContent = 'Načítám volné dny…';
    resetTime();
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
    hint.textContent = firstFree ? 'Zvýrazněné dny mají volné termíny.' : 'V nejbližší době bohužel nejsou volné termíny. Zavolejte nám prosím.';
    renderCalendar();
    if (preselectDate && days[preselectDate]) selectDate(preselectDate);
    preselectDate = '';
  }

  function renderCalendar() {
    calTitle.textContent = `${MONTHS[viewMonth]} ${viewYear}`;
    calGrid.innerHTML = '';
    DOW.forEach((d) => {
      const el = document.createElement('div');
      el.className = 'cal-dow';
      el.textContent = d;
      calGrid.appendChild(el);
    });
    const first = new Date(Date.UTC(viewYear, viewMonth, 1));
    const offset = (first.getUTCDay() + 6) % 7; // pondělí = 0
    const count = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    for (let i = 0; i < offset; i++) calGrid.appendChild(document.createElement('div'));
    for (let d = 1; d <= count; d++) {
      const date = iso(viewYear, viewMonth, d);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-day';
      btn.textContent = d;
      if (date === today) btn.classList.add('today');
      if (days[date]) {
        btn.classList.add('available');
        btn.addEventListener('click', () => selectDate(date));
      } else {
        btn.disabled = true;
      }
      if (date === inputDate.value) btn.classList.add('selected');
      btn.dataset.date = date;
      calGrid.appendChild(btn);
    }
    const keys = Object.keys(days);
    const monthKey = `${viewYear}-${pad(viewMonth + 1)}`;
    navBtns[0].disabled = !keys.length || keys[0].slice(0, 7) >= monthKey;
    navBtns[1].disabled = !keys.length || keys[keys.length - 1].slice(0, 7) <= monthKey;
  }

  navBtns.forEach((b) => b.addEventListener('click', () => {
    viewMonth += Number(b.dataset.dir);
    if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
    if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
    renderCalendar();
  }));

  function resetTime() {
    inputDate.value = '';
    inputTime.value = '';
    stepTime.disabled = true;
    stepContact.disabled = true;
    summary.hidden = true;
    slotsEl.innerHTML = '<p class="muted small">Nejdříve vyberte den.</p>';
  }

  async function selectDate(date) {
    inputDate.value = date;
    inputTime.value = '';
    stepContact.disabled = true;
    summary.hidden = true;
    calGrid.querySelectorAll('.cal-day').forEach((b) => b.classList.toggle('selected', b.dataset.date === date));
    stepTime.disabled = false;
    slotsEl.innerHTML = '<p class="muted small">Načítám…</p>';
    const res = await fetch(`/api/terminy?sluzba=${encodeURIComponent(service().value)}&datum=${date}`);
    const { slots } = await res.json();
    slotsEl.innerHTML = '';
    if (!slots.length) {
      slotsEl.innerHTML = '<p class="muted small">Tento den už je bohužel obsazený.</p>';
      return;
    }
    slots.forEach((s) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'slot';
      b.textContent = s;
      b.addEventListener('click', () => selectTime(s, b));
      slotsEl.appendChild(b);
      if (s === preselectTime) selectTime(s, b);
    });
    preselectTime = '';
    if (window.innerWidth < 900) stepTime.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function selectTime(time, btn) {
    inputTime.value = time;
    slotsEl.querySelectorAll('.slot').forEach((b) => b.classList.toggle('selected', b === btn));
    stepContact.disabled = false;
    const svc = service();
    const name = svc.closest('.svc-option').querySelector('.svc-name').textContent;
    summary.textContent = `${name} · ${formatDate(inputDate.value)} v ${time}`;
    summary.hidden = false;
    if (window.innerWidth < 900) stepContact.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  form.querySelectorAll('input[name="serviceId"]').forEach((r) => r.addEventListener('change', () => {
    preselectDate = inputDate.value; // zkusit zachovat zvolený den
    loadDays();
    if (window.innerWidth < 900) stepDate.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));

  form.addEventListener('submit', (e) => {
    if (!inputDate.value || !inputTime.value) {
      e.preventDefault();
      alert('Vyberte prosím den a čas.');
    }
  });

  if (service()) loadDays();
})();
