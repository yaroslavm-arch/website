(() => {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobileMq = window.matchMedia('(max-width: 767px)');
  const body = document.body;

  const samePage = (url) => {
    const norm = (p) => p.replace(/index\.html$/, '');
    return url.protocol === location.protocol && url.host === location.host && norm(url.pathname) === norm(location.pathname);
  };

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target === '_blank' || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.protocol !== location.protocol || url.host !== location.host) return;

    if (samePage(url)) {
      closeMenu();
      if (url.hash) {
        const target = document.querySelector(decodeURIComponent(url.hash));
        if (target) {
          e.preventDefault();
          target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
          history.pushState(null, '', url.hash);
        }
      }
      return;
    }
    if (reduceMotion) return;
    e.preventDefault();
    closeMenu();
    body.classList.add('is-leaving');
    setTimeout(() => { location.href = url.href; }, 520);
  });

  // возврат кнопкой «назад» из bfcache — убираем шторку
  window.addEventListener('pageshow', (e) => { if (e.persisted) body.classList.remove('is-leaving'); });

  document.querySelectorAll('[data-split]').forEach((el) => {
    const words = el.textContent.trim().split(/\s+/);
    el.setAttribute('aria-label', el.textContent.trim());
    el.textContent = '';
    words.forEach((w, i) => {
      const outer = document.createElement('span');
      outer.className = 'w';
      outer.setAttribute('aria-hidden', 'true');
      const inner = document.createElement('span');
      inner.style.setProperty('--wi', i);
      inner.textContent = w;
      outer.appendChild(inner);
      if (i) el.appendChild(document.createTextNode(' '));
      el.appendChild(outer);
    });
  });
  document.querySelectorAll('[data-stagger]').forEach((el) => {
    [...el.children].forEach((c, i) => c.style.setProperty('--si', i));
  });

  document.querySelectorAll('.reveal').forEach((el) => {
    const siblings = [...el.parentElement.children].filter((c) => c.classList.contains('reveal'));
    const i = siblings.indexOf(el);
    const step = el.parentElement.matches('.steps') ? 150 : 90;
    if (i > 0) el.style.setProperty('--d', `${Math.min(i, 5) * step}ms`);
  });

  const toReveal = document.querySelectorAll('.reveal, [data-split], [data-stagger], .devices');
  if ('IntersectionObserver' in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        // карточки кейсов в мобильной ленте показываем все сразу, чтобы при свайпе не было «пустых» карточек
        const group = en.target.matches('[data-case-card]') ? en.target.parentElement.querySelectorAll('[data-case-card]') : [en.target];
        group.forEach((el) => { el.classList.add('is-visible'); io.unobserve(el); });
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    toReveal.forEach((el) => io.observe(el));
  } else {
    toReveal.forEach((el) => el.classList.add('is-visible'));
  }

  const header = document.querySelector('[data-header]');

  const burger = document.querySelector('[data-burger]');
  const menu = document.querySelector('[data-menu]');
  function closeMenu() {
    if (!menu || !menu.classList.contains('is-open')) return;
    menu.classList.remove('is-open');
    burger.setAttribute('aria-expanded', 'false');
  }
  if (burger && menu) {
    burger.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = menu.classList.toggle('is-open');
      burger.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', (e) => { if (!menu.contains(e.target)) closeMenu(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
  }

  const heroLaptop = document.querySelector('.devices__laptop');
  const heroPhone = document.querySelector('.devices__phone');
  const ctaPhone = document.querySelector('.cta__phone');
  const stages = [...document.querySelectorAll('.stage')];

  function onScroll() {
    const y = scrollY;
    if (header) {
      header.classList.toggle('is-scrolled', y > 10);
    }
    if (reduceMotion) return;
    const vh = innerHeight;
    if (heroLaptop && y < vh * 1.5) {
      heroLaptop.style.setProperty('--py', `${y * -0.04}px`);
      heroPhone.style.setProperty('--py', `${y * -0.12}px`);
    }
    if (ctaPhone) {
      const r = ctaPhone.parentElement.parentElement.getBoundingClientRect();
      if (r.bottom > 0 && r.top < vh) {
        const p = (r.top + r.height / 2 - vh / 2) / vh;
        ctaPhone.style.setProperty('--py', `${p * 50}px`);
      }
    }
    if (!mobileMq.matches) {
      stages.forEach((s) => {
        const r = s.getBoundingClientRect();
        if (r.bottom < 0 || r.top > vh) return;
        const p = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / vh));
        s.style.setProperty('--p', p.toFixed(3));
      });
    }
  }
  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { onScroll(); ticking = false; });
  }, { passive: true });
  onScroll();

  const track = document.querySelector('[data-cases]');
  const dotsBox = document.querySelector('[data-cases-dots]');
  if (track && dotsBox) {
    const cards = [...track.querySelectorAll('[data-case-card]')];
    const dots = cards.map((card, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', `Кейс ${i + 1}`);
      b.addEventListener('click', () => scrollToCard(i));
      dotsBox.appendChild(b);
      return b;
    });

    const scrollToCard = (i) => {
      const c = cards[i];
      track.scrollTo({
        left: c.offsetLeft - (track.clientWidth - c.offsetWidth) / 2,
        behavior: reduceMotion ? 'auto' : 'smooth',
      });
    };

    const update = () => {
      if (!mobileMq.matches) {
        cards.forEach((c) => { c.style.removeProperty('--dist'); c.style.removeProperty('--dir'); });
        return;
      }
      const center = track.scrollLeft + track.clientWidth / 2;
      let best = 0, bestD = Infinity;
      cards.forEach((c, i) => {
        const cc = c.offsetLeft + c.offsetWidth / 2;
        const raw = (cc - center) / (c.offsetWidth + 16);
        const d = Math.min(1, Math.abs(raw));
        c.style.setProperty('--dist', reduceMotion ? 0 : d.toFixed(3));
        c.style.setProperty('--dir', Math.sign(raw));
        if (Math.abs(raw) < bestD) { bestD = Math.abs(raw); best = i; }
      });
      dots.forEach((d, i) => d.setAttribute('aria-current', String(i === best)));
    };

    let raf = 0;
    track.addEventListener('scroll', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    }, { passive: true });
    addEventListener('resize', update);
    mobileMq.addEventListener('change', update);
    update();

    // подсказка «листай»: лёгкий сдвиг ленты при первом появлении
    if ('IntersectionObserver' in window && !reduceMotion) {
      let touched = false;
      track.addEventListener('pointerdown', () => { touched = true; }, { once: true });
      const hint = new IntersectionObserver(([en]) => {
        if (!en.isIntersecting || !mobileMq.matches) return;
        hint.disconnect();
        setTimeout(() => {
          if (touched || track.scrollLeft > 4) return;
          track.style.scrollSnapType = 'none';
          track.scrollTo({ left: 70, behavior: 'smooth' });
          setTimeout(() => {
            track.scrollTo({ left: 0, behavior: 'smooth' });
            setTimeout(() => { track.style.scrollSnapType = ''; }, 500);
          }, 550);
        }, 900);
      }, { threshold: 0.6 });
      hint.observe(track);
    }
  }

  let toast, toastTimer;
  const showToast = (text) => {
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(toast);
    }
    toast.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    toast.append(text);
    toast.classList.remove('is-shown');
    void toast.offsetWidth; // перезапуск анимации при повторном клике
    toast.classList.add('is-shown');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-shown'), 2200);
  };
  const copyText = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) {}
    const ta = document.createElement('textarea'); // запасной путь для http без HTTPS
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (_) {}
    ta.remove(); return ok;
  };
  document.querySelectorAll('[data-copy]').forEach((el) => {
    el.addEventListener('click', async (e) => {
      e.preventDefault();
      if (e.detail) el.blur(); // клик мышью — без рамки фокуса
      if (await copyText(el.dataset.copy)) showToast(el.dataset.copyMsg || 'Скопировано');
      else location.href = el.href; // копирование недоступно — открываем почту/звонилку
    });
  });

  if (!reduceMotion && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const root = document.documentElement;
    const LERP = 0.1; // доля оставшегося пути за кадр (60 к/с)
    let target = window.scrollY, current = target, raf = 0, last = 0;
    const maxScroll = () => root.scrollHeight - window.innerHeight;
    // колесо над собственным скроллящимся блоком — не перехватываем
    const scrollsInside = (el, dy) => {
      for (; el && el !== document.body && el !== root; el = el.parentElement) {
        if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY) || el.scrollHeight <= el.clientHeight + 1) continue;
        if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
      }
      return false;
    };
    const tick = (now) => {
      const dt = last ? Math.min(now - last, 64) : 16.7;
      last = now;
      current += (target - current) * (1 - Math.pow(1 - LERP, dt / 16.7));
      if (Math.abs(target - current) < 0.5) current = target;
      window.scrollTo({ top: current, behavior: 'instant' });
      raf = current === target ? 0 : requestAnimationFrame(tick);
    };
    window.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.defaultPrevented) return; // зум страницы
      const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? window.innerHeight : 1);
      if (!dy || Math.abs(e.deltaX) > Math.abs(dy) || scrollsInside(e.target, dy)) return;
      e.preventDefault();
      if (!raf) { target = current = window.scrollY; last = 0; raf = requestAnimationFrame(tick); }
      target = Math.max(0, Math.min(maxScroll(), target + dy));
    }, { passive: false });
    // прокрутку начал кто-то другой (ползунок, клавиши, якорная ссылка) — уступаем ему
    window.addEventListener('scroll', () => {
      if (raf && Math.abs(window.scrollY - current) > 2) { cancelAnimationFrame(raf); raf = 0; }
      if (!raf) target = current = window.scrollY;
    }, { passive: true });
  }
})();
