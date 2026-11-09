(() => {
  const form = document.getElementById('voucher-form');
  const card = document.getElementById('voucher-card');
  if (!form || !card) return;

  const amountEl = document.getElementById('vc-amount');
  const forEl = document.getElementById('vc-for');
  const dedEl = document.getElementById('vc-ded');
  const custom = form.querySelector('.custom-amount');
  const customInput = form.querySelector('input[name=customAmount]');

  function amount() {
    const sel = form.querySelector('input[name=amount]:checked');
    if (!sel) return 0;
    return sel.value === 'custom' ? parseInt(customInput.value, 10) || 0 : parseInt(sel.value, 10);
  }

  let last = null;
  function update() {
    const sel = form.querySelector('input[name=amount]:checked');
    custom.hidden = !sel || sel.value !== 'custom';
    customInput.required = !custom.hidden;
    const a = amount();
    const text = a ? `${a.toLocaleString('cs-CZ')} Kč` : '— Kč';
    if (text !== last) {
      amountEl.textContent = text;
      amountEl.classList.remove('bump');
      void amountEl.offsetWidth;
      amountEl.classList.add('bump');
      last = text;
    }
    forEl.textContent = form.recipient.value.trim();
    dedEl.textContent = form.dedication.value.trim() ? `„${form.dedication.value.trim()}“` : '';
  }
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  update();

  // 3D náklon karty podle kurzoru
  if (window.matchMedia('(pointer: fine)').matches) {
    const wrap = card.parentElement;
    wrap.addEventListener('mousemove', (e) => {
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      card.style.setProperty('--ry', `${px * 14}deg`);
      card.style.setProperty('--rx', `${-py * 10}deg`);
    });
    wrap.addEventListener('mouseleave', () => {
      card.style.setProperty('--ry', '0deg');
      card.style.setProperty('--rx', '0deg');
    });
  }
})();
