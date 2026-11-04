(() => {
  'use strict';

  const WHATSAPP = '6289639222480';
  const WA_TEXT = encodeURIComponent('Halo admissions Kanaan Kubu Raya, saya ingin bertanya tentang PSB 2027/2028.');
  const FALLBACK_URL = 'data/fallback.json';
  const POLL_MS = 60000;

  // Jadwal gelombang tidak tersedia di spreadsheet. Rentang ini adalah
  // konfigurasi tanggal yang dipakai untuk memilih gelombang aktif.
  const WAVE_WINDOWS = [
    { match: /early\s*bird/i, start: '2026-08-01', end: '2026-10-31' },
    { match: /khusus/i, start: '2026-11-01', end: '2026-11-30' },
    { match: /year\s*end/i, start: '2026-12-01', end: '2026-12-31' },
    { match: /gel(?:\.)?\s*1/i, start: '2027-01-01', end: '2027-02-28' },
    { match: /normal/i, start: '2027-03-01', end: '2027-07-31' },
  ];

  const state = {
    data: null,
    levelId: null,
    tierId: null,
    schemeId: null,
    loading: false,
    connectionLost: false,
    lastTotal: null,
    priceRendered: false,
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const el = {
    levelsGrid: $('#levels-grid'),
    levelTabs: $('#level-tabs'),
    tierChips: $('#tier-chips'),
    tierSelect: $('#tier-select'),
    tierHint: $('#tier-hint'),
    priceCard: $('#price-card'),
    toast: $('#toast'),
    heroFreePrice: $('#hero-free-price'),
    heroFreeMeta: $('#hero-free-meta'),
    yearNodes: $$('[data-year]'),
    levelCount: $('[data-level-count]'),
    navToggle: $('[data-nav-toggle]'),
    header: $('[data-header]'),
    progress: $('#page-progress'),
    navLinks: $$('#main-nav a'),
  };

  const icons = {
    seedling: '<path d="M12 21v-7m0 0c0-4.5-3.1-7.3-7-7.3.2 4.5 3.1 7.3 7 7.3Zm0-2c0-4 2.8-6.7 6.7-6.7-.2 4-2.8 6.7-6.7 6.7Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />',
    blocks: '<rect x="4" y="4" width="6" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.4" /><rect x="14" y="4" width="6" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.4" /><rect x="4" y="14" width="6" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.4" /><rect x="14" y="14" width="6" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.4" />',
    sun: '<circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" stroke-width="1.4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />',
    book: '<path d="M4 5.5c2.4-1 5.2-1 8 1 2.8-2 5.6-2 8-1v13c-2.4-1-5.2-1-8 1-2.8-2-5.6-2-8-1v-13Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" /><path d="M12 6.5v13" fill="none" stroke="currentColor" stroke-width="1.4" />',
    compass: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.4" /><path d="m15.4 8.6-2 4.8-4.8 2 2-4.8 4.8-2Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />',
    spark: '<path d="M12 2.5c.7 5 3.9 8.2 8.9 8.9-5 .7-8.2 3.9-8.9 8.9-.7-5-3.9-8.2-8.9-8.9 5-.7 8.2-3.9 8.9-8.9Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />',
    wifiOff: '<path d="M3 4l18 16M8.5 8.7A12 12 0 0 1 20 9.3M3.5 9.3a14 14 0 0 1 3.2-.9M6.7 13a9 9 0 0 1 2.6-.7M10 16.5a4 4 0 0 1 4 0" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" /><circle cx="12" cy="20" r="1" fill="currentColor" />',
  };

  function money(amount, { free = 'FREE' } = {}) {
    if (!Number.isFinite(Number(amount))) return '—';
    if (Number(amount) === 0) return free;
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(Number(amount));
  }

  function localDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function waveForToday(today = localDateKey()) {
    return WAVE_WINDOWS.find((wave) => today >= wave.start && today <= wave.end) || null;
  }

  function defaultTierForLevel(level) {
    if (!level || !level.tiers || !level.tiers.length) return null;
    const wave = waveForToday();
    if (wave) {
      const match = level.tiers.find((tier) => wave.match.test(tier.name));
      if (match) return match;
    }
    return level.tiers.find((tier) => /normal/i.test(tier.name)) || level.tiers[level.tiers.length - 1];
  }

  function activeTier() {
    return state.data?.levels.find((level) => level.id === state.levelId)?.tiers.find((tier) => tier.id === state.tierId) || null;
  }

  function activeLevel() {
    return state.data?.levels.find((level) => level.id === state.levelId) || null;
  }

  function activeScheme() {
    return activeLevel()?.installments.find((scheme) => scheme.id === state.schemeId) || activeLevel()?.installments[0] || null;
  }

  function iconFor(id) {
    const map = { pg: 'seedling', 'tk-a': 'blocks', 'tk-b': 'sun', sd: 'book', smp: 'compass' };
    return icons[map[id]] || icons.spark;
  }

  function badgeMarkup(tier) {
    if (!tier) return '';
    const isFree = tier.uangPangkal && tier.uangPangkal.amount === 0;
    if (isFree || !tier.badge) return '';
    return `<span class="badge badge-gold">${tier.badge}</span>`;
  }

  function savingsMarkup(tier) {
    if (!tier || !tier.savings) return '';
    return `<span class="badge badge-outline">Hemat ${money(tier.savings)}</span>`;
  }

  function renderMeta(meta) {
    el.yearNodes.forEach((node) => {
      node.textContent = meta.year || '2027/2028';
    });
    if (el.levelCount) el.levelCount.textContent = String(meta.levelCount || state.data.levels.length);
    if (el.heroFreePrice && meta.freeLevel) {
      el.heroFreePrice.textContent = 'FREE 100%';
      el.heroFreeMeta.textContent = `${meta.freeLevel} · PSB ${meta.year}`;
    }
  }

  function renderLevels() {
    if (!el.levelsGrid) return;
    el.levelsGrid.innerHTML = state.data.levels
      .map((level, index) => {
        const active = level.id === state.levelId;
        const start = level.startingUangPangkal;
        return `
          <button class="level-card${active ? ' is-active' : ''}" type="button" data-level="${level.id}" aria-pressed="${active}" style="--accent:${level.accent}">
            <span class="level-top">
              <span class="level-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">${iconFor(level.id)}</svg>
              </span>
              <span class="level-index">0${index + 1}</span>
            </span>
            <span class="level-name">${level.name}</span>
            <span class="level-tagline">${level.tagline}</span>
            <span class="level-desc">${level.description}</span>
            <span class="level-price">
              <span>Uang pangkal mulai</span>
              <strong>${money(start, { free: 'FREE' })}</strong>
            </span>
          </button>`;
      })
      .join('');
  }

  function renderLevelTabs() {
    if (!el.levelTabs) return;
    el.levelTabs.innerHTML = state.data.levels
      .map((level) => {
        const active = level.id === state.levelId;
        return `<button type="button" role="tab" aria-selected="${active}" class="${active ? 'is-active' : ''}" data-level-tab="${level.id}">${level.name}</button>`;
      })
      .join('');
  }

  function renderTierChips() {
    if (!el.tierChips) return;
    const level = activeLevel();
    if (!level) return;
    el.tierChips.innerHTML = level.tiers
      .map((tier) => {
        const active = tier.id === state.tierId;
        return `<button type="button" role="tab" aria-selected="${active}" class="tier-chip${active ? ' is-active' : ''}" data-tier="${tier.id}">${tier.name}</button>`;
      })
      .join('');

    const defaultTier = defaultTierForLevel(level);
    const single = level.tiers.length <= 1;
    if (el.tierChips) el.tierChips.hidden = single;
    if (el.tierSelect) {
      el.tierSelect.innerHTML = level.tiers
        .map((tier) => `<option value="${tier.id}">${tier.name}</option>`)
        .join('');
      el.tierSelect.value = state.tierId;
      el.tierSelect.hidden = single;
    }
    if (el.tierHint) {
      if (single) {
        el.tierHint.textContent = `Uang pangkal ${level.name} gratis untuk PSB ${state.data.meta.year}.`;
      } else if (!defaultTier) {
        el.tierHint.textContent = 'Pilih gelombang untuk melihat rincian biaya.';
      } else if (defaultTier.id === state.tierId) {
        el.tierHint.textContent = `Aktif: ${defaultTier.name} · semua gelombang bisa dipilih.`;
      } else {
        el.tierHint.textContent = `Melihat ${activeTier()?.name || 'gelombang lain'} · aktif: ${defaultTier.name}.`;
      }
    }
  }

  function breakdownMarkup(tier) {
    return (tier.breakdown || [])
      .map((row) => `<li><span>${row.label.replace(/\+/g, '\u00A0+\u00A0')}</span><strong>${money(row.amount, { free: 'FREE' })}</strong></li>`)
      .join('');
  }

  function recurringMarkup(level) {
    if (!level.recurring || !level.recurring.length) {
      return '<li class="is-empty"><span>Biaya berulang</span><strong>—</strong></li>';
    }
    return level.recurring
      .map(
        (row) => `<li><span>${row.label}<small>${row.period === 'sekali' ? 'sekali\u00A0bayar' : `per\u00A0${row.period}`}</small></span><strong>${money(row.amount)}</strong></li>`
      )
      .join('');
  }

  function schemeMarkup(level) {
    if (!level.installments || !level.installments.length) return '';
    const scheme = activeScheme();
    if (!scheme) return '';
    const buttons =
      level.installments.length > 1
        ? `<div class="scheme-tabs" role="tablist" aria-label="Pilih skema cicilan">
            ${level.installments
              .map(
                (item) =>
                  `<button type="button" role="tab" aria-selected="${item.id === scheme.id}" class="${item.id === scheme.id ? 'is-active' : ''}" data-scheme="${item.id}">${item.name}</button>`
              )
              .join('')}
          </div>`
        : `<span class="scheme-label">${scheme.name}</span>`;

    const payments = (scheme.items || [])
      .map(
        (item) =>
          `<div class="pay-item" title="${item.note || ''}"><span>${item.label.replace(/\s*\([^)]*\)\s*/g, ' ').trim()}</span><strong>${money(item.amount)}</strong></div>`
      )
      .join('');

    return `
      <div class="installments">
        <div class="price-section-head">
          <h4>Cicilan</h4>
          ${buttons}
        </div>
        <div class="pay-grid">${payments}</div>
        <p class="installment-note"><a href="https://wa.me/6289639222480?text=Halo%20admissions%20Kanaan%20Kubu%20Raya%2C%20saya%20ingin%20bertanya%20tentang%20cicilan%20custom%20PSB%202027%2F2028." target="_blank" rel="noopener">Cicilan custom via WhatsApp &rarr;</a></p>
      </div>`;
  }

  function renderPriceDetail() {
    if (!el.priceCard) return;
    const level = activeLevel();
    const tier = activeTier();
    if (!level || !tier) return;

    const isFree = tier.uangPangkal && tier.uangPangkal.amount === 0;
    const displayName = isFree ? 'FREE 100%' : tier.name;
    const previousTotal = state.lastTotal;
    const shouldCount = state.priceRendered && Number.isFinite(previousTotal) && previousTotal !== tier.total;

    el.priceCard.setAttribute('aria-busy', 'false');
    el.priceCard.innerHTML = `
      <div class="price-head">
        <div class="price-title">
          <span class="price-eyebrow">${level.name} · PSB ${state.data.meta.year}</span>
          <h3>${displayName}</h3>
          <div class="price-badges">
            ${badgeMarkup(tier)}
            ${savingsMarkup(tier)}
          </div>
        </div>
        <div class="price-total">
          <span>Total biaya awal</span>
          <strong id="price-value"${shouldCount ? ' data-count="' + tier.total + '"' : ''}>${money(tier.total)}</strong>
          <small>${(tier.breakdown || []).length} komponen awal</small>
        </div>
      </div>
      <div class="price-body">
        <div class="breakdown">
          <div class="price-section-head"><h4>Rincian awal</h4><span>Dibayar sekali</span></div>
          <ul class="breakdown-list">${breakdownMarkup(tier)}</ul>
        </div>
        <div class="recurring-card">
          <div class="price-section-head"><h4>Biaya lainnya</h4><span>Sesuai periode</span></div>
          <ul class="recurring-list">${recurringMarkup(level)}</ul>
        </div>
      </div>
      ${schemeMarkup(level)}`;

    if (shouldCount) {
      countUp($('#price-value'), previousTotal, tier.total);
    }
    state.lastTotal = tier.total;
    state.priceRendered = true;
  }

  function countUp(node, from, to) {
    if (!node) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      node.textContent = money(to);
      return;
    }
    const start = performance.now();
    const duration = 620;
    const frame = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      node.textContent = money(Math.round(from + (to - from) * eased));
      if (progress < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  function renderAll() {
    if (!state.data) return;
    const level = activeLevel();
    if (!level) return;
    if (!level.tiers.some((tier) => tier.id === state.tierId)) {
      state.tierId = defaultTierForLevel(level)?.id || level.tiers[0]?.id;
    }
    if (!level.installments.some((scheme) => scheme.id === state.schemeId)) {
      state.schemeId = level.installments[0]?.id || null;
    }
    renderMeta(state.data.meta);
    renderLevels();
    renderLevelTabs();
    renderTierChips();
    renderPriceDetail();
  }

  function selectLevel(levelId) {
    if (!state.data || state.levelId === levelId) return;
    const previousTier = activeTier();
    const level = state.data.levels.find((item) => item.id === levelId);
    if (!level) return;
    state.levelId = levelId;
    state.tierId = level.tiers.find((tier) => tier.name === previousTier?.name)?.id || defaultTierForLevel(level)?.id;
    state.schemeId = level.installments[0]?.id || null;
    state.lastTotal = null;
    state.priceRendered = false;
    renderAll();
  }

  function selectTier(tierId) {
    const level = activeLevel();
    if (!level || !level.tiers.some((tier) => tier.id === tierId)) return;
    if (state.tierId === tierId) return;
    state.tierId = tierId;
    state.schemeId = level.installments[0]?.id || null;
    renderTierChips();
    renderPriceDetail();
  }

  function selectScheme(schemeId) {
    const level = activeLevel();
    if (!level || !level.installments.some((item) => item.id === schemeId)) return;
    state.schemeId = schemeId;
    renderPriceDetail();
  }

  function applyData(data, { toast = false } = {}) {
    if (!data || !Array.isArray(data.levels) || !data.levels.length) {
      throw new Error('Data biaya tidak valid.');
    }
    const previousRevision = state.data?.meta?.revision;
    const previousLevel = state.levelId;
    state.data = data;

    const keepLevel = data.levels.find((level) => level.id === previousLevel);
    const level = keepLevel || data.levels[0];
    state.levelId = level.id;

    const currentTier = level.tiers.find((tier) => tier.id === state.tierId);
    state.tierId = currentTier?.id || defaultTierForLevel(level)?.id || level.tiers[0]?.id;
    state.schemeId = level.installments[0]?.id || null;

    if (previousRevision && previousRevision !== data.meta.revision && toast) {
      showToast('Harga terbaru sudah tampil.');
    }
    renderAll();

    if (data.meta.stale) {
      showToast('Menampilkan data terakhir. Koneksi ke data biaya sedang bermasalah.');
    }
  }

  async function fetchLive() {
    if (!window.KanaanPricing || !window.XLSX) throw new Error('Pustaka data belum siap.');
    const url = `${window.KanaanPricing.EXPORT_URL}&cachebust=${Date.now()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    try {
      const response = await fetch(url, { signal: controller.signal, cache: 'no-store', redirect: 'follow' });
      if (!response.ok) throw new Error(`Data biaya membalas HTTP ${response.status}`);
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength < 1000) throw new Error('Data biaya tidak lengkap.');
      const data = window.KanaanPricing.parseBuffer(buffer);
      data.meta.stale = false;
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchFallback() {
    const response = await fetch(FALLBACK_URL, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`Fallback membalas HTTP ${response.status}`);
    const data = await response.json();
    data.meta = { ...data.meta, stale: true, fetchedAt: new Date().toISOString() };
    return data;
  }

  async function load({ initial = false } = {}) {
    if (state.loading) return;
    state.loading = true;
    if (initial && el.priceCard) el.priceCard.setAttribute('aria-busy', 'true');
    try {
      const data = await fetchLive();
      state.connectionLost = false;
      applyData(data, { toast: !initial });
    } catch (error) {
      console.warn('[PSB] Data live gagal:', error.message);
      if (!state.data) {
        try {
          const fallback = await fetchFallback();
          state.connectionLost = true;
          applyData(fallback);
        } catch (fallbackError) {
          console.warn('[PSB] Fallback gagal:', fallbackError.message);
          renderLoadError();
        }
      } else {
        state.connectionLost = true;
      }
    } finally {
      state.loading = false;
      if (el.priceCard) el.priceCard.setAttribute('aria-busy', 'false');
    }
  }

  function renderLoadError() {
    if (!el.priceCard) return;
    el.priceCard.setAttribute('aria-busy', 'false');
    el.priceCard.innerHTML = `
      <div class="price-error">
        <span class="price-error-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${icons.wifiOff}</svg></span>
        <div>
          <h3>Biaya belum bisa dimuat.</h3>
          <p>Periksa koneksi internet, lalu muat ulang halaman. Atau hubungi admissions untuk informasi terbaru.</p>
          <div class="price-error-actions">
            <button class="btn btn-primary" type="button" data-retry>Muat ulang</button>
            <a class="btn btn-outline" data-wa href="#kontak" target="_blank" rel="noreferrer">WhatsApp</a>
          </div>
        </div>
      </div>`;
  }

  function showToast(message) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => el.toast.classList.remove('is-visible'), 4200);
  }

  function updateWaLinks() {
    $$('[data-wa]').forEach((link) => {
      link.setAttribute('href', `https://wa.me/${WHATSAPP}?text=${WA_TEXT}`);
    });
  }

  function setupReveal() {
    const nodes = $$('[data-reveal]');
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      nodes.forEach((node) => node.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.08 }
    );
    nodes.forEach((node) => observer.observe(node));
  }

  function onScroll() {
    const scrollY = window.scrollY;
    if (el.header) el.header.classList.toggle('is-scrolled', scrollY > 24);
    const height = document.documentElement.scrollHeight - window.innerHeight;
    if (el.progress) el.progress.style.transform = `scaleX(${height > 0 ? Math.min(1, scrollY / height) : 0})`;

    const activation = scrollY + window.innerHeight * 0.34;
    let current = '';
    $$('section[id]').forEach((section) => {
      if (section.offsetTop <= activation) current = section.id;
    });
    el.navLinks.forEach((link) => {
      const href = link.getAttribute('href') || '';
      link.classList.toggle('is-active', href === `#${current}`);
    });
  }

  function bindEvents() {
    if (el.navToggle) {
      el.navToggle.addEventListener('click', () => {
        const open = document.body.classList.toggle('nav-open');
        el.navToggle.setAttribute('aria-expanded', String(open));
      });
    }
    el.navLinks.forEach((link) => {
      link.addEventListener('click', () => {
        document.body.classList.remove('nav-open');
        if (el.navToggle) el.navToggle.setAttribute('aria-expanded', 'false');
      });
    });

    if (el.levelsGrid) {
      el.levelsGrid.addEventListener('click', (event) => {
        const card = event.target.closest('[data-level]');
        if (!card) return;
        selectLevel(card.dataset.level);
        if (window.matchMedia('(max-width: 860px)').matches && el.priceCard) {
          el.priceCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    }

    if (el.levelTabs) {
      el.levelTabs.addEventListener('click', (event) => {
        const tab = event.target.closest('[data-level-tab]');
        if (tab) selectLevel(tab.dataset.levelTab);
      });
    }

    if (el.tierChips) {
      el.tierChips.addEventListener('click', (event) => {
        const chip = event.target.closest('[data-tier]');
        if (chip) selectTier(chip.dataset.tier);
      });
    }

    if (el.tierSelect) {
      el.tierSelect.addEventListener('change', () => selectTier(el.tierSelect.value));
    }

    if (el.priceCard) {
      el.priceCard.addEventListener('click', (event) => {
        const scheme = event.target.closest('[data-scheme]');
        if (scheme) selectScheme(scheme.dataset.scheme);
        if (event.target.closest('[data-retry]')) {
          load({ initial: true });
        }
      });
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.data) load();
    });

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
  }

  function setupButtonFx() {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    document.addEventListener('pointerdown', (event) => {
      if (reduce.matches) return;
      const control = event.target.closest('button, .btn');
      if (!control || control.disabled || control.getAttribute('aria-disabled') === 'true') return;
      const rect = control.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2;
      const ripple = document.createElement('span');
      ripple.className = 'btn-ripple';
      ripple.setAttribute('aria-hidden', 'true');
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${event.clientY - rect.top - size / 2}px`;
      control.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 650);
    });
  }

  function boot() {
    updateWaLinks();
    setupReveal();
    setupButtonFx();
    bindEvents();
    onScroll();
    load({ initial: true });
    setInterval(() => {
      if (!document.hidden) load();
    }, POLL_MS);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
