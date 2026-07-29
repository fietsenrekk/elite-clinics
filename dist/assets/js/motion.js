/* ============================================================================
   ELITE CLINICS — motion
   ----------------------------------------------------------------------------
   No framework, no smooth-scroll hijack, no second RAF loop.

   Everything below is progressive enhancement: with this file blocked the page
   renders complete and static, because .rv / .frame--rv only ever *remove*
   their starting state. The `js` class on <html> is what arms them.

   One reveal vocabulary, two variants:
     .rv          copy rises 1.15rem and fades in
     .frame--rv   the image scale-reveals 1.06 → 1.0 behind its frame
   plus a shared 8% parallax inside frames, and the brand line drawing itself.
   ========================================================================= */
(() => {
  'use strict';

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches) return;

  /* ── reveals ─────────────────────────────────────────────────────────────
     One observer for every revealed thing. Elements unobserve after firing —
     nothing re-animates on the way back up, which is what makes a page feel
     settled rather than restless. */
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('is-in');
      io.unobserve(e.target);
    }
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.01 });

  const observe = () => {
    for (const el of document.querySelectorAll('.rv, .frame--rv, .rule--draw, .stroke--draw')) {
      if (el.dataset.seen) continue;
      el.dataset.seen = '1';
      // already above the fold on load: reveal immediately, no flash
      const r = el.getBoundingClientRect();
      if (r.top < innerHeight * 0.9 && r.bottom > 0) el.classList.add('is-in');
      else io.observe(el);
    }
  };

  /* ── the drawn line ──────────────────────────────────────────────────────
     stroke-dasharray needs the real path length, and only the browser knows
     it. Set it as a custom property so the CSS keeps ownership of the timing. */
  for (const svg of document.querySelectorAll('.stroke--draw')) {
    let len = 0;
    for (const p of svg.querySelectorAll('path')) len = Math.max(len, p.getTotalLength());
    if (len) svg.style.setProperty('--len', Math.ceil(len));
  }

  observe();

  /* ── parallax + scroll progress ──────────────────────────────────────────
     A single rAF loop, only scheduled while a scroll is pending, and only
     touching elements currently on screen. 8% of frame height, no more —
     at 20% you notice the effect instead of the photograph. */
  const PARALLAX = 0.08;
  const frames = [...document.querySelectorAll('.frame--par')];
  const progress = document.querySelector('.progress');
  const visible = new Set();

  if (frames.length) {
    const pio = new IntersectionObserver((entries) => {
      for (const e of entries) e.isIntersecting ? visible.add(e.target) : visible.delete(e.target);
      schedule();
    }, { rootMargin: '20% 0px' });
    frames.forEach((f) => pio.observe(f));
  }

  let ticking = false;

  function frame() {
    ticking = false;
    const vh = innerHeight;

    for (const el of visible) {
      // the <picture>, which is what CSS scales too — never the <img> inside it
      const media = el.querySelector('picture') || el.firstElementChild;
      if (!media) continue;
      const r = el.getBoundingClientRect();
      // -1 when the frame sits below the fold, +1 when it has left the top
      const t = (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2);
      const shift = -t * r.height * PARALLAX * 0.5;
      media.style.transform = `translate3d(0, ${shift.toFixed(2)}px, 0) scale(${1 + PARALLAX})`;
    }

    if (progress) {
      const max = document.documentElement.scrollHeight - innerHeight;
      progress.style.setProperty('--p', max > 0 ? (scrollY / max).toFixed(4) : 0);
    }
  }

  function schedule() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(frame);
  }

  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule, { passive: true });
  schedule();

  /* ── mobile menu ─────────────────────────────────────────────────────────
     The panel is a plain [hidden] element, so if this never runs the burger
     simply does nothing and the full nav is still in the footer. */
  const burger = document.querySelector('.burger');
  const menu = document.getElementById('menu');

  if (burger && menu) {
    const setOpen = (open) => {
      burger.setAttribute('aria-expanded', String(open));
      menu.hidden = !open;
      document.documentElement.style.overflow = open ? 'hidden' : '';
      if (open) menu.querySelector('a')?.focus();
      else burger.focus();
    };

    burger.addEventListener('click', () => setOpen(menu.hidden));
    menu.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) setOpen(false); });

    // keep focus inside the panel while it is open
    menu.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const f = [...menu.querySelectorAll('a, button')].filter((el) => el.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });

    matchMedia('(min-width: 64em)').addEventListener('change', (m) => { if (m.matches) setOpen(false); });
  }
})();
