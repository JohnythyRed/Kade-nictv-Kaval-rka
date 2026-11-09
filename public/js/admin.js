(() => {
  const pad = (n) => String(n).padStart(2, '0');
  const fromMin = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  let uid = Date.now();

  // ---------- Opakovatelné řádky v editoru obsahu ----------
  document.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]');
    if (add) {
      const tpl = document.getElementById(add.dataset.add);
      const prefix = `${add.dataset.prefix}[${uid++}]`;
      const target = add.dataset.target
        ? document.querySelector(add.dataset.target)
        : add.parentElement.querySelector(':scope > [data-list]');
      const wrap = document.createElement('div');
      wrap.innerHTML = tpl.innerHTML.replaceAll('__p__', prefix);
      const row = wrap.firstElementChild;
      target.appendChild(row);
      row.querySelector('input, textarea')?.focus();
      return;
    }
    const remove = e.target.closest('[data-remove-row]');
    if (remove) {
      const row = remove.closest('[data-row]');
      const isCat = row.classList.contains('cat-block');
      if (!isCat || confirm('Odstranit celou kategorii včetně služeb?')) row.remove();
    }
  });

  // ---------- Modální okna ----------
  document.querySelectorAll('dialog [data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  document.querySelectorAll('dialog.modal').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

  const addModal = document.getElementById('add-modal');
  const addForm = document.getElementById('add-booking-form');
  function openAdd(date, time) {
    if (!addModal) return;
    if (date) addForm.date.value = date;
    addForm.time.value = time || '';
    addModal.showModal();
    addForm.name.focus();
  }
  document.querySelector('[data-open-add]')?.addEventListener('click', () => openAdd());

  // ---------- Týdenní kalendář ----------
  const detail = document.getElementById('detail-modal');
  document.querySelectorAll('.wk-col').forEach((col) => {
    const px = Number(col.dataset.px);
    const start = Number(col.dataset.start);
    const ghost = col.querySelector('.wk-ghost');
    const minuteAt = (e) => {
      const y = e.clientY - col.getBoundingClientRect().top;
      return start + Math.max(0, Math.floor(y / px / 15) * 15);
    };
    col.addEventListener('mousemove', (e) => {
      if (e.target.closest('.wk-ev')) { ghost.style.display = 'none'; return; }
      ghost.style.display = '';
      const m = minuteAt(e);
      ghost.style.top = `${(m - start) * px}px`;
      ghost.textContent = `+ ${fromMin(m)}`;
    });
    col.addEventListener('click', (e) => {
      const ev = e.target.closest('.wk-ev');
      if (ev) {
        const b = JSON.parse(ev.dataset.booking);
        detail.querySelector('#d-name').textContent = b.name;
        detail.querySelector('#d-service').textContent = b.service + (b.price ? ` · ${b.price.toLocaleString('cs-CZ')} Kč` : '');
        detail.querySelector('#d-when').textContent = b.when;
        detail.querySelector('#d-phone').innerHTML = '';
        if (b.phone && b.phone !== '-') {
          const a = document.createElement('a');
          a.href = `tel:${b.phone.replace(/\s/g, '')}`;
          a.textContent = b.phone;
          detail.querySelector('#d-phone').appendChild(a);
        }
        detail.querySelector('#d-email').textContent = b.email || '–';
        detail.querySelector('#d-note').textContent = b.note || '–';
        const card = detail.querySelector('#d-card');
        card.hidden = !b.key;
        card.href = `/admin/zakaznice/${encodeURIComponent(b.key || '')}`;
        detail.querySelector('#d-cancel').action = `/admin/rezervace/${b.id}/zrusit`;
        detail.showModal();
        return;
      }
      openAdd(col.dataset.date, fromMin(minuteAt(e)));
    });
  });
})();
