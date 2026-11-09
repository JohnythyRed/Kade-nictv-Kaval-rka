/**
 * Drum – 3D „válec“ pro výběr hodnoty (jako na iPhonu).
 * Ovládání: tažení myší/prstem se setrvačností, kolečko myši, šipky, klik na položku.
 * Zakázané položky se přeskakují – válec se vždy přichytí k nejbližší povolené.
 */
(function () {
  const ITEM_H = 52;
  const STEP = 22; // stupňů mezi položkami
  const RADIUS = (ITEM_H / 2) / Math.tan((STEP / 2) * (Math.PI / 180));
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let uid = 0;

  class Drum {
    constructor(el, { onChange } = {}) {
      this.el = el;
      this.cyl = el.querySelector('.drum-cyl');
      this.cyl.style.transform = `translateZ(${-RADIUS}px)`;
      this.onChange = onChange || (() => {});
      this.items = [];
      this.nodes = [];
      this.pos = 0;
      this.value = null;
      this.anim = null;
      this.id = `drum${++uid}`;
      this.bind();
    }

    setItems(items, value) {
      this.items = items;
      this.cyl.innerHTML = '';
      this.nodes = items.map((it, i) => {
        const n = document.createElement('div');
        n.className = 'drum-item';
        n.id = `${this.id}-${i}`;
        n.setAttribute('role', 'option');
        n.textContent = it.label;
        n.addEventListener('click', () => { if (!this.moved) this.animateTo(this.nearestEnabled(i)); });
        this.cyl.appendChild(n);
        return n;
      });
      const idx = items.findIndex((it) => it.value === value);
      this.pos = this.nearestEnabled(idx >= 0 ? idx : 0);
      this.value = null;
      this.render();
      this.commit();
    }

    /** Aktualizuje zakázané položky; když je aktuální zakázaná, přetočí na nejbližší povolenou. */
    setDisabled(fn) {
      this.items.forEach((it, i) => { it.disabled = fn(it); });
      this.render();
      const cur = Math.round(this.pos);
      if (this.items[cur]?.disabled) this.animateTo(this.nearestEnabled(cur));
      else { this.value = null; this.commit(); }
    }

    nearestEnabled(i) {
      const n = this.items.length;
      i = Math.max(0, Math.min(n - 1, i));
      for (let d = 0; d < n; d++) {
        if (this.items[i + d] && !this.items[i + d].disabled) return i + d;
        if (this.items[i - d] && !this.items[i - d].disabled) return i - d;
      }
      return i;
    }

    render() {
      const sel = Math.round(this.pos);
      this.nodes.forEach((n, i) => {
        const angle = (i - this.pos) * STEP;
        if (Math.abs(angle) > 95) { n.style.visibility = 'hidden'; return; }
        n.style.visibility = 'visible';
        n.style.transform = `rotateX(${-angle}deg) translateZ(${RADIUS}px)`;
        n.style.opacity = Math.max(0.08, Math.cos(angle * Math.PI / 180) ** 1.6);
        n.classList.toggle('selected', i === sel);
        n.classList.toggle('disabled', !!this.items[i].disabled);
        n.setAttribute('aria-selected', String(i === sel));
        n.setAttribute('aria-disabled', String(!!this.items[i].disabled));
      });
      if (this.nodes[sel]) this.el.setAttribute('aria-activedescendant', this.nodes[sel].id);
      if (sel !== this.lastTick) {
        if (this.dragging && navigator.vibrate) navigator.vibrate(4);
        this.lastTick = sel;
      }
    }

    commit() {
      const it = this.items[Math.round(this.pos)];
      if (!it || it.disabled) return;
      if (it.value !== this.value) {
        this.value = it.value;
        this.onChange(it.value);
      }
    }

    clamp(p, rubber = true) {
      const max = this.items.length - 1;
      if (!rubber) return Math.max(0, Math.min(max, p));
      if (p < 0) return p * 0.3;
      if (p > max) return max + (p - max) * 0.3;
      return p;
    }

    animateTo(target, duration) {
      cancelAnimationFrame(this.anim);
      const from = this.pos;
      const dist = Math.abs(target - from);
      const dur = reduced ? 0 : (duration ?? Math.min(900, 220 + dist * 110));
      const start = performance.now();
      const ease = (x) => 1 - (1 - x) ** 4;
      const step = (now) => {
        const p = dur ? Math.min(1, (now - start) / dur) : 1;
        this.pos = from + (target - from) * ease(p);
        this.render();
        if (p < 1) this.anim = requestAnimationFrame(step);
        else { this.pos = target; this.render(); this.commit(); }
      };
      this.anim = requestAnimationFrame(step);
    }

    bind() {
      const el = this.el;
      let startY = 0; let startPos = 0; let lastY = 0; let lastT = 0; let velocity = 0;

      el.addEventListener('pointerdown', (e) => {
        if (!this.items.length) return;
        cancelAnimationFrame(this.anim);
        this.dragging = true;
        this.moved = false;
        startY = lastY = e.clientY;
        startPos = this.pos;
        lastT = performance.now();
        velocity = 0;
        el.setPointerCapture(e.pointerId);
      });

      el.addEventListener('pointermove', (e) => {
        if (!this.dragging) return;
        const now = performance.now();
        if (Math.abs(e.clientY - startY) > 4) this.moved = true;
        const dt = Math.max(1, now - lastT);
        velocity = 0.8 * ((lastY - e.clientY) / ITEM_H / dt) + 0.2 * velocity; // položek / ms
        lastY = e.clientY;
        lastT = now;
        this.pos = this.clamp(startPos + (startY - e.clientY) / ITEM_H);
        this.render();
      });

      const end = () => {
        if (!this.dragging) return;
        this.dragging = false;
        if (performance.now() - lastT > 80) velocity = 0;
        const projected = this.clamp(this.pos + velocity * 220, false);
        this.animateTo(this.nearestEnabled(Math.round(projected)));
        setTimeout(() => { this.moved = false; }, 0);
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);

      let wheelTimer;
      el.addEventListener('wheel', (e) => {
        if (!this.items.length) return;
        e.preventDefault();
        cancelAnimationFrame(this.anim);
        const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        this.pos = this.clamp(this.pos + delta / ITEM_H * 0.5, false);
        this.render();
        clearTimeout(wheelTimer);
        wheelTimer = setTimeout(() => this.animateTo(this.nearestEnabled(Math.round(this.pos))), 120);
      }, { passive: false });

      el.addEventListener('keydown', (e) => {
        const cur = Math.round(this.pos);
        const move = (dir) => {
          let i = cur + dir;
          while (this.items[i] && this.items[i].disabled) i += dir;
          if (this.items[i]) this.animateTo(i, 260);
        };
        if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
        else if (e.key === 'Home') { e.preventDefault(); this.animateTo(this.nearestEnabled(0)); }
        else if (e.key === 'End') { e.preventDefault(); this.animateTo(this.nearestEnabled(this.items.length - 1)); }
      });
    }
  }

  window.Drum = Drum;
}());
