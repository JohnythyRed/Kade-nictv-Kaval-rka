(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  // ---------- Mobilní menu ----------
  const toggle = document.querySelector('.nav-toggle');
  const nav = document.getElementById('main-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
      document.documentElement.classList.toggle('nav-open', open);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) toggle.click(); });
  }

  // ---------- Hlavička, ukazatel scrollu, mobilní tlačítko ----------
  const header = document.querySelector('.site-header');
  const progress = document.querySelector('.scroll-progress');
  const mobileCta = document.querySelector('.mobile-cta');
  const parallaxEls = $$('[data-parallax]');
  let ticking = false;
  function onScroll() {
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    header?.classList.toggle('scrolled', y > 30);
    progress?.style.setProperty('--progress', max > 0 ? y / max : 0);
    mobileCta?.classList.toggle('show', y > window.innerHeight * 0.6);
    if (!reduced) {
      parallaxEls.forEach((el) => {
        const r = el.getBoundingClientRect();
        const offset = (r.top + r.height / 2 - window.innerHeight / 2) * Number(el.dataset.parallax);
        el.style.translate = `0 ${offset.toFixed(1)}px`;
      });
    }
    ticking = false;
  }
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  // ---------- Rozdělení nadpisů na písmena ----------
  function splitText(el) {
    let i = 0;
    const walk = (node) => {
      [...node.childNodes].forEach((child) => {
        if (child.nodeType === Node.TEXT_NODE) {
          const frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            const word = document.createElement('span');
            word.className = 'word';
            [...part].forEach((ch) => {
              const c = document.createElement('span');
              c.className = 'char';
              c.textContent = ch;
              c.style.setProperty('--i', i++);
              word.appendChild(c);
            });
            frag.appendChild(word);
          });
          child.replaceWith(frag);
        } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== 'BR') {
          walk(child);
        }
      });
    };
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    walk(el);
    $$('.word', el).forEach((w) => w.setAttribute('aria-hidden', 'true'));
    el.classList.add('split');
  }
  $$('[data-split]').forEach(splitText);

  // ---------- Objevování při scrollu ----------
  const counters = new WeakSet();
  function countUp(el) {
    if (counters.has(el)) return;
    counters.add(el);
    const target = parseFloat(el.dataset.count);
    const decimals = Number(el.dataset.decimals || 0);
    const suffix = el.dataset.suffix || '';
    const fmt = (v) => v.toLocaleString('cs-CZ', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;
    if (reduced) { el.textContent = fmt(target); return; }
    const start = performance.now();
    const dur = 1800;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / dur);
      el.textContent = fmt(target * (1 - (1 - p) ** 4));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const el = entry.target;
      el.classList.add('in-view');
      $$('[data-count]', el).forEach(countUp);
      if (el.dataset.count) countUp(el);
      io.unobserve(el);
    });
  }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
  $$('[data-reveal], .split, [data-count], .draw, .feature, .price-category').forEach((el) => io.observe(el));

  // ---------- Magnetická tlačítka ----------
  if (finePointer && !reduced) {
    $$('.magnetic').forEach((btn) => {
      btn.addEventListener('mousemove', (e) => {
        const r = btn.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) * 0.25;
        const y = (e.clientY - r.top - r.height / 2) * 0.35;
        btn.style.transform = `translate(${x}px, ${y}px)`;
      });
      btn.addEventListener('mouseleave', () => { btn.style.transform = ''; });
    });

    // Náklon karet + světlo podle kurzoru
    $$('[data-tilt]').forEach((card) => {
      card.addEventListener('mousemove', (e) => {
        const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width;
        const py = (e.clientY - r.top) / r.height;
        card.style.transform = `perspective(900px) rotateX(${(0.5 - py) * 6}deg) rotateY(${(px - 0.5) * 8}deg) translateY(-6px)`;
        card.style.setProperty('--mx', `${px * 100}%`);
        card.style.setProperty('--my', `${py * 100}%`);
      });
      card.addEventListener('mouseleave', () => { card.style.transform = ''; });
    });
  }

  // ---------- Hero: zlaté „vlasy“ na plátně ----------
  const canvas = document.getElementById('hero-canvas');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    const hero = canvas.parentElement;
    let w = 0; let h = 0; let dpr = 1;
    let running = true;
    const mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999 };
    const STRANDS = window.innerWidth < 700 ? 18 : 34;
    const strands = Array.from({ length: STRANDS }, (_, i) => ({
      base: i / (STRANDS - 1),
      amp: 30 + Math.random() * 60,
      freq: 0.0016 + Math.random() * 0.0018,
      speed: 0.00018 + Math.random() * 0.00028,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.06 + Math.random() * 0.22,
      width: 0.6 + Math.random() * 1.1,
    }));

    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = hero.clientWidth;
      h = hero.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw(time) {
      ctx.clearRect(0, 0, w, h);
      mouse.x += (mouse.tx - mouse.x) * 0.08;
      mouse.y += (mouse.ty - mouse.y) * 0.08;
      const grad = ctx.createLinearGradient(w * 0.2, 0, w, h);
      grad.addColorStop(0, 'rgba(201,166,107,0)');
      grad.addColorStop(0.45, 'rgba(230,207,159,1)');
      grad.addColorStop(1, 'rgba(154,121,67,.6)');
      ctx.strokeStyle = grad;
      strands.forEach((s) => {
        ctx.globalAlpha = s.alpha;
        ctx.lineWidth = s.width;
        ctx.beginPath();
        // Prameny vycházejí z pravého horního rohu a splývají doleva dolů
        for (let x = -40; x <= w + 40; x += 14) {
          const t = x / w;
          let y = h * (0.1 + s.base * 0.85) + (1 - t) * h * 0.18
            + Math.sin(x * s.freq + time * s.speed + s.phase) * s.amp * (0.4 + t)
            + Math.sin(x * s.freq * 2.3 - time * s.speed * 1.7) * s.amp * 0.25;
          const dx = x - mouse.x;
          const dy = y - mouse.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 60000) y += (dy > 0 ? 1 : -1) * 60 * Math.exp(-d2 / 14000);
          if (x === -40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }

    function loop(time) {
      if (!running) return;
      draw(time);
      requestAnimationFrame(loop);
    }

    resize();
    window.addEventListener('resize', resize);
    hero.addEventListener('pointermove', (e) => {
      const r = hero.getBoundingClientRect();
      mouse.tx = e.clientX - r.left;
      mouse.ty = e.clientY - r.top;
    });
    hero.addEventListener('pointerleave', () => { mouse.tx = -9999; mouse.ty = -9999; });

    if (reduced) {
      draw(0);
    } else {
      new IntersectionObserver(([entry]) => {
        const was = running;
        running = entry.isIntersecting && !document.hidden;
        if (running && !was) requestAnimationFrame(loop);
      }).observe(hero);
      document.addEventListener('visibilitychange', () => {
        const was = running;
        running = !document.hidden;
        if (running && !was) requestAnimationFrame(loop);
      });
      requestAnimationFrame(loop);
    }
  }

  // ---------- Před / po ----------
  $$('[data-ba]').forEach((ba) => {
    const range = ba.querySelector('input[type=range]');
    const set = (v) => { ba.style.setProperty('--pos', `${v}%`); };
    range.addEventListener('input', () => set(range.value));
    // Úvodní „nápověda“ – jezdec se jednou zhoupne
    if (!reduced) {
      new IntersectionObserver(([entry], obs) => {
        if (!entry.isIntersecting) return;
        obs.disconnect();
        const start = performance.now();
        const anim = (now) => {
          const p = Math.min(1, (now - start) / 1800);
          const v = 50 + Math.sin(p * Math.PI * 2) * 18 * (1 - p);
          set(v);
          range.value = v;
          if (p < 1) requestAnimationFrame(anim);
        };
        setTimeout(() => requestAnimationFrame(anim), 400);
      }, { threshold: 0.6 }).observe(ba);
    }
  });

  // ---------- FAQ – plynulé rozbalení ----------
  $$('.faq-item').forEach((item) => {
    const summary = item.querySelector('summary');
    const body = item.querySelector('.faq-body');
    summary.addEventListener('click', (e) => {
      if (reduced) return;
      e.preventDefault();
      if (item.open) {
        const anim = body.animate([{ height: `${body.scrollHeight}px`, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 450, easing: 'cubic-bezier(.22,1,.36,1)' });
        anim.onfinish = () => { item.open = false; };
      } else {
        item.open = true;
        body.animate([{ height: '0px', opacity: 0 }, { height: `${body.scrollHeight}px`, opacity: 1 }], { duration: 550, easing: 'cubic-bezier(.22,1,.36,1)' });
      }
    });
  });

  // ---------- Lightbox ----------
  const lightbox = document.querySelector('.lightbox');
  if (lightbox) {
    const img = lightbox.querySelector('img');
    const close = () => { lightbox.hidden = true; img.src = ''; };
    $$('[data-lightbox]').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        img.src = a.href;
        img.alt = a.querySelector('img')?.alt || '';
        lightbox.hidden = false;
      });
    });
    lightbox.addEventListener('click', (e) => { if (e.target !== img) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }

  // ---------- Mapa až po kliknutí ----------
  $$('[data-load-map]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const map = btn.closest('[data-map-src]');
      const iframe = document.createElement('iframe');
      iframe.src = map.dataset.mapSrc;
      iframe.title = 'Mapa';
      iframe.loading = 'lazy';
      iframe.referrerPolicy = 'no-referrer-when-downgrade';
      map.innerHTML = '';
      map.appendChild(iframe);
    });
  });

  // ---------- Konfety na potvrzovacích stránkách ----------
  if (document.querySelector('[data-confetti]') && !reduced) {
    const c = document.createElement('canvas');
    c.className = 'confetti';
    document.body.appendChild(c);
    const ctx = c.getContext('2d');
    const W = c.width = window.innerWidth;
    const H = c.height = window.innerHeight;
    const colors = ['#c9a66b', '#e6cf9f', '#9a7943', '#f3e3bf', '#12100d'];
    const parts = Array.from({ length: 120 }, () => ({
      x: W / 2 + (Math.random() - 0.5) * 120, y: H * 0.35,
      vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4,
      r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
      s: 4 + Math.random() * 6, color: colors[Math.floor(Math.random() * colors.length)],
    }));
    const start = performance.now();
    const frame = (now) => {
      ctx.clearRect(0, 0, W, H);
      parts.forEach((p) => {
        p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.fillStyle = p.color; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        ctx.restore();
      });
      if (now - start < 3500) requestAnimationFrame(frame); else c.remove();
    };
    setTimeout(() => requestAnimationFrame(frame), 500);
  }
})();
