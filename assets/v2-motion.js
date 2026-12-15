/* v2-motion.js — Floating Preview, Slide-Over Drawer, Sticky Split-Screen & Staggered Reveals */
(function () {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  // 1. Floating Preview Thumbnail on Case Hover (Desktop)
  const preview = document.getElementById('hover-preview');
  const previewImg = document.getElementById('hover-preview-img');
  if (preview && previewImg && finePointer && !reduced) {
    document.querySelectorAll('.case').forEach((c) => {
      const sum = c.querySelector('summary');
      const imgBtn = c.querySelector('.case-art .evidence');
      if (!sum || !imgBtn) return;
      sum.addEventListener('pointerenter', () => {
        previewImg.src = imgBtn.dataset.image || '';
        preview.classList.add('is-visible');
      });
      sum.addEventListener('pointermove', (e) => {
        const x = Math.min(window.innerWidth - 260, Math.max(20, e.clientX + 24));
        const y = Math.min(window.innerHeight - 260, Math.max(20, e.clientY - 120));
        preview.style.setProperty('--hx', x + 'px');
        preview.style.setProperty('--hy', y + 'px');
      });
      sum.addEventListener('pointerleave', () => {
        preview.classList.remove('is-visible');
      });
    });
  }

  // 2. Slide-Over Case Drawer
  const drawer = document.getElementById('case-drawer');
  const drawerIdx = document.getElementById('drawer-idx');
  const drawerTitle = document.getElementById('drawer-title');
  const drawerBody = document.getElementById('drawer-body');
  const closeDrawerBtn = document.getElementById('close-drawer');
  const lightbox = document.getElementById('lightbox');

  function openCaseDrawer(caseEl) {
    if (!drawer || !caseEl) return;
    const idx = caseEl.querySelector('.idx')?.textContent || '';
    const title = caseEl.querySelector('h3')?.textContent || '';
    const body = caseEl.querySelector('.case-body');
    if (!body) return;

    drawerIdx.textContent = idx;
    drawerTitle.textContent = title;
    drawerBody.innerHTML = '';
    const clone = body.cloneNode(true);
    clone.querySelectorAll('[data-image]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const im = document.getElementById('lightbox-img');
        im.src = btn.dataset.image;
        im.alt = btn.dataset.caption || '';
        document.getElementById('lightbox-caption').textContent = btn.dataset.caption || '';
        lightbox.showModal();
      });
    });
    drawerBody.appendChild(clone);

    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    if (preview) preview.classList.remove('is-visible');
  }

  function closeCaseDrawer() {
    if (!drawer) return;
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  if (drawer) {
    document.querySelectorAll('.case summary').forEach((sum) => {
      sum.addEventListener('click', (e) => {
        e.preventDefault();
        openCaseDrawer(sum.closest('.case'));
      });
    });

    document.addEventListener('click', (e) => {
      const trigger = e.target.closest('[data-open-case]');
      if (!trigger) return;
      const targetCase = document.getElementById('case-' + trigger.dataset.openCase);
      if (targetCase) {
        setTimeout(() => openCaseDrawer(targetCase), 250);
      }
    });

    closeDrawerBtn?.addEventListener('click', closeCaseDrawer);
    drawer.querySelector('.drawer-backdrop')?.addEventListener('click', closeCaseDrawer);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && drawer.classList.contains('is-open')) closeCaseDrawer();
    });
  }

  // 3. Sticky Split-Screen Active Step Observer
  const processSteps = document.querySelectorAll('.thinking-split .process article');
  if (processSteps.length && 'IntersectionObserver' in window) {
    const stepObs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            processSteps.forEach((s) => s.classList.remove('is-active'));
            entry.target.classList.add('is-active');
          }
        });
      },
      { rootMargin: '-35% 0px -45% 0px' }
    );
    processSteps.forEach((s) => stepObs.observe(s));
  }

  // 4. Staggered Scroll Reveals (with immediate viewport check so nothing ever stays hidden)
  const revealTargets = document.querySelectorAll('.process article, .gallery .evidence, .service, .case');
  if (revealTargets.length && !reduced && 'IntersectionObserver' in window) {
    const revObs = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
            entry.target.classList.add('is-in');
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.01, rootMargin: '80px 0px 80px 0px' }
    );
    revealTargets.forEach((el, i) => {
      if (el.getBoundingClientRect().top < window.innerHeight * 1.1) {
        el.classList.add('is-in');
      } else {
        el.classList.add('v2-reveal');
        el.style.setProperty('--stagger', ((i % 4) * 70) + 'ms');
        revObs.observe(el);
      }
    });
  }

  // 5. Mobile Floating Dock Active State
  const dockLinks = document.querySelectorAll('.mobile-dock a[href^="#"]');
  if (dockLinks.length) {
    const syncDock = () => {
      let current = 'brief';
      for (const id of ['brief', 'thinking', 'work']) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top < window.innerHeight * 0.45) current = id;
      }
      dockLinks.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === '#' + current));
    };
    window.addEventListener('scroll', syncDock, { passive: true });
    syncDock();
  }
})();
