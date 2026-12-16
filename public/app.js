(() => {
  'use strict';

  const WHATSAPP = '6289639222480';
  const WA_TEXT = encodeURIComponent('Halo admissions Kanaan Kubu Raya, saya ingin bertanya tentang PSB 2027/2028.');
  const FALLBACK_URL = 'data/fallback.json';
  const POLL_MS = 60000;

  // Jadwal gelombang tidak tersedia di spreadsheet. Rentang ini adalah
  // konfigurasi tanggal yang dipakai untuk memilih gelombang aktif.
  const WAVE_WINDOWS = [
    { match: /early\s*bird/i, start: '2026-08-01', end: '2026-10-31', label: 'Early Bird', period: 'Agu–Okt 2026' },
    { match: /khusus/i, start: '2026-11-01', end: '2026-11-30', label: 'Khusus', period: 'Nov 2026' },
    { match: /year\s*end/i, start: '2026-12-01', end: '2026-12-31', label: 'Year End', period: 'Des 2026' },
    { match: /gel(?:\.)?\s*1/i, start: '2027-01-01', end: '2027-02-28', label: 'Gel 1', period: 'Jan–Feb 2027' },
    { match: /normal/i, start: '2027-03-01', end: '2027-07-31', label: 'Normal', period: 'Mar–Jul 2027' },
  ];

  const state = {
    data: null,
    levelId: null,
    tierId: null,
    schemeId: null,
    loading: false,
    connectionLost: false,
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  let priceLiveTimer = 0;

  const el = {
    levelsGrid: $('#levels-grid'),
    levelTabs: $('#level-tabs'),
    tierChips: $('#tier-chips'),
    tierSelect: $('#tier-select'),
    tierHint: $('#tier-hint'),
    priceCard: $('#price-card'),
    priceLive: $('#price-live'),
    toast: $('#toast'),
    heroFreePrice: $('#hero-free-price'),
    heroFreeMeta: $('#hero-free-meta'),
    yearNodes: $$('[data-year]'),
    levelCount: $('[data-level-count]'),
    navToggle: $('[data-nav-toggle]'),
    header: $('[data-header]'),
    progress: $('#page-progress'),
    campusImage: $('.campus-media > img'),
    heroArt: $('.hero-art'),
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

  const idr = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  });

  function money(amount, { free = 'FREE' } = {}) {
    if (!Number.isFinite(Number(amount))) return '—';
    if (Number(amount) === 0) return free;
    return idr.format(Number(amount));
  }

  function reduceMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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

  function waveForTier(tier) {
    if (!tier) return null;
    return WAVE_WINDOWS.find((wave) => wave.match.test(tier.name)) || null;
  }

  function periodForTier(tier) {
    return waveForTier(tier)?.period || '';
  }

  function waveLegend(level) {
    return WAVE_WINDOWS
      .filter((wave) => level.tiers.some((tier) => wave.match.test(tier.name)))
      .map((wave) => `${wave.label} ${wave.period}`)
      .join(' · ');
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
          <button class="level-card${active ? ' is-active' : ''}" type="button" data-level="${level.id}" data-reveal aria-pressed="${active}" style="--accent:${level.accent};--delay:${index * 65}ms">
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
    observeReveal($$('.level-card', el.levelsGrid));
  }

  function renderLevelTabs() {
    if (!el.levelTabs) return;
    const signature = state.data.levels.map((level) => `${level.id}:${level.name}`).join('|');
    const rebuilt = el.levelTabs.dataset.signature !== signature;

    if (rebuilt) {
      el.levelTabs.innerHTML =
        '<span class="level-tab-indicator" aria-hidden="true"></span>' +
        state.data.levels
          .map((level) => {
            const active = level.id === state.levelId;
            return `<button type="button" role="tab" aria-selected="${active}" class="${active ? 'is-active' : ''}" data-level-tab="${level.id}">${level.name}</button>`;
          })
          .join('');
      el.levelTabs.dataset.signature = signature;
    } else {
      $$('[data-level-tab]', el.levelTabs).forEach((tab) => {
        const active = tab.dataset.levelTab === state.levelId;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
      });
    }

    requestAnimationFrame(() => moveLevelIndicator(!rebuilt));
  }

  function moveLevelIndicator(animate = true) {
    if (!el.levelTabs) return;
    const indicator = $('.level-tab-indicator', el.levelTabs);
    const active = $('[data-level-tab].is-active', el.levelTabs);
    if (!indicator || !active) return;
    const left = active.offsetLeft;
    const width = active.offsetWidth;

    if (!animate) {
      indicator.style.transition = 'none';
      indicator.style.width = `${width}px`;
      indicator.style.transform = `translate3d(${left}px, 0, 0)`;
      void indicator.offsetWidth;
      indicator.style.transition = '';
    } else {
      indicator.style.width = `${width}px`;
      indicator.style.transform = `translate3d(${left}px, 0, 0)`;
    }
  }

  function renderTierChips() {
    if (!el.tierChips) return;
    const level = activeLevel();
    if (!level) return;
    el.tierChips.innerHTML = level.tiers
      .map((tier) => {
        const active = tier.id === state.tierId;
        const period = periodForTier(tier);
        const label = period ? `${tier.name} (${period})` : tier.name;
        return `<button type="button" role="tab" aria-selected="${active}" class="tier-chip${active ? ' is-active' : ''}" data-tier="${tier.id}"${period ? ` title="Periode ${period}"` : ''} aria-label="${label.replace(/"/g, '&quot;')}">${tier.name}</button>`;
      })
      .join('');

    const defaultTier = defaultTierForLevel(level);
    const single = level.tiers.length <= 1;
    if (el.tierChips) el.tierChips.hidden = single;
    if (el.tierSelect) {
      el.tierSelect.innerHTML = level.tiers
        .map((tier) => {
          const period = periodForTier(tier);
          return `<option value="${tier.id}">${tier.name}${period ? ` · ${period}` : ''}</option>`;
        })
        .join('');
      el.tierSelect.value = state.tierId;
      el.tierSelect.hidden = single;
    }
    if (el.tierHint) {
      if (single) {
        el.tierHint.textContent = `Uang pangkal ${level.name} gratis untuk PSB ${state.data.meta.year}.`;
      } else {
        const selected = activeTier();
        const selectedPeriod = periodForTier(selected);
        const defaultPeriod = periodForTier(defaultTier);
        const legend = document.createElement('span');
        legend.className = 'wave-legend';
        legend.textContent = waveLegend(level);
        const active = document.createElement('span');
        active.className = 'wave-active';
        if (!defaultTier) {
          active.textContent = 'Pilih gelombang untuk melihat rincian biaya.';
        } else if (defaultTier.id === state.tierId) {
          active.textContent = `Aktif: ${defaultTier.name}${defaultPeriod ? ` · ${defaultPeriod}` : ''}.`;
        } else {
          active.textContent = `Melihat ${selected?.name || 'gelombang lain'}${selectedPeriod ? ` · ${selectedPeriod}` : ''} · aktif: ${defaultTier.name}${defaultPeriod ? ` (${defaultPeriod})` : ''}.`;
        }
        el.tierHint.replaceChildren(legend, active);
      }
    }
  }

  function updatePriceWa(level, tier, displayName) {
    const link = $('#price-wa', el.priceCard);
    if (!link) return;
    const period = periodForTier(tier);
    const message = `Halo Admissions Sekolah Kristen Kanaan Kubu Raya, saya ingin bertanya tentang PSB ${state.data.meta.year} untuk ${level.name} - ${displayName}${period ? ` (${period})` : ''}. Total biaya awal ${money(tier.total)}. Mohon informasi pendaftaran dan rincian biaya.`;
    link.href = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(message)}`;
  }

  function percentText(item, scheme) {
    let percent = item.percent !== null && item.percent !== undefined && Number.isFinite(Number(item.percent)) ? Number(item.percent) : null;
    if (percent === null && scheme && Number(scheme.total)) {
      percent = (Number(item.amount) / Number(scheme.total)) * 100;
    }
    if (percent === null) return '';
    const rounded = Math.round(percent * 10) / 10;
    return `(${Number.isInteger(rounded) ? rounded : rounded.toFixed(1).replace('.', ',')}%)`;
  }

  function payLabelMarkup(item, scheme) {
    const label = String(item.label || 'Pembayaran').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    const percent = percentText(item, scheme);
    return `${label}${percent ? ` <em class="pay-percent">${percent}</em>` : ''}`;
  }

  function priceSkeleton() {
    return `
      <div class="price-head">
        <div class="price-title">
          <span class="price-eyebrow" data-price="eyebrow"></span>
          <h3 data-price="title"></h3>
          <div class="price-badges" data-price="badges"></div>
        </div>
        <div class="price-total">
          <span>Total biaya awal</span>
          <div class="price-value-wrap"><strong id="price-value" data-amount data-amount-key="total"></strong></div>
          <div class="price-total-meta">
            <small data-price="components"></small>
            <a class="price-wa" id="price-wa" href="https://wa.me/6289639222480" target="_blank" rel="noopener">Tanya via WhatsApp <span aria-hidden="true">↗</span></a>
          </div>
        </div>
      </div>
      <div class="price-body">
        <div class="breakdown">
          <div class="price-section-head"><h4>Rincian awal</h4><span>Dibayar sekali</span></div>
          <ul class="breakdown-list" data-list="breakdown"></ul>
        </div>
        <div class="recurring-card">
          <div class="price-section-head"><h4>Biaya lainnya</h4><span>Sesuai periode</span></div>
          <ul class="recurring-list" data-list="recurring"></ul>
        </div>
      </div>
      <div class="installments" data-installments hidden>
        <div class="price-section-head">
          <h4>Cicilan</h4>
          <div class="scheme-slot" data-price="schemes"></div>
        </div>
        <div class="pay-grid" data-list="payments"></div>
        <p class="installment-note"><a href="https://wa.me/6289639222480?text=Halo%20admissions%20Kanaan%20Kubu%20Raya%2C%20saya%20ingin%20bertanya%20tentang%20cicilan%20custom%20PSB%202027%2F2028." target="_blank" rel="noopener">Cicilan custom via WhatsApp &rarr;</a></p>
      </div>`;
  }

  function trimChildren(parent, count) {
    while (parent.children.length > count) parent.lastElementChild.remove();
  }

  function ensureChild(parent, index, tagName) {
    while (parent.children.length <= index) parent.appendChild(document.createElement(tagName));
    return parent.children[index];
  }

  function stopNumberMotion(node) {
    node._motionToken = (node._motionToken || 0) + 1;
  }

  function scrambleNumber(node, target, previous) {
    if (!target || reduceMotion()) {
      node.textContent = target;
      return;
    }
    const token = node._motionToken;
    const chars = Array.from(target);
    const digitIndexes = chars.map((char, index) => (/\d/.test(char) ? index : -1)).filter((index) => index >= 0);
    if (!digitIndexes.length) {
      node.textContent = target;
      return;
    }
    const start = performance.now();
    const delay = 70;
    const duration = 500;
    const tick = (now) => {
      if (node._motionToken !== token) return;
      const elapsed = now - start;
      if (elapsed < delay) {
        node.textContent = previous;
        requestAnimationFrame(tick);
        return;
      }
      const progress = Math.min(1, (elapsed - delay) / duration);
      const resolved = Math.floor(progress * digitIndexes.length);
      let output = '';
      chars.forEach((char, index) => {
        if (!/\d/.test(char)) {
          output += char;
          return;
        }
        output += digitIndexes.indexOf(index) < resolved ? char : String(Math.floor(Math.random() * 10));
      });
      node.textContent = output;
      if (progress < 1) {
        requestAnimationFrame(tick);
      } else {
        node.textContent = target;
      }
    };
    requestAnimationFrame(tick);
  }

  function setAmount(node, amount, { animate = false } = {}) {
    if (!node) return;
    stopNumberMotion(node);
    const value = Number.isFinite(Number(amount)) ? String(Number(amount)) : '';
    const previousValue = node.dataset.amountValue;
    const target = money(amount, { free: 'FREE' });
    node.dataset.amount = value;
    node.dataset.amountValue = value;
    if (animate && previousValue && previousValue !== value && !reduceMotion()) {
      scrambleNumber(node, target, node.textContent || money(previousValue));
    } else {
      node.textContent = target;
    }
  }

  function syncBreakdown(tier, animate) {
    const list = $('[data-list="breakdown"]', el.priceCard);
    const rows = tier.breakdown || [];
    trimChildren(list, rows.length);
    rows.forEach((row, index) => {
      const item = ensureChild(list, index, 'li');
      let label = item.querySelector('span');
      if (!label) {
        label = document.createElement('span');
        item.appendChild(label);
      }
      let amount = item.querySelector('strong');
      if (!amount) {
        amount = document.createElement('strong');
        item.appendChild(amount);
      }
      label.textContent = row.label.replace(/\+/g, '\u00A0+\u00A0');
      setAmount(amount, row.amount, { animate });
    });
  }

  function syncRecurring(level, animate) {
    const list = $('[data-list="recurring"]', el.priceCard);
    const rows = level.recurring && level.recurring.length
      ? level.recurring
      : [{ label: 'Biaya berulang', amount: null, period: null }];
    trimChildren(list, rows.length);
    rows.forEach((row, index) => {
      const item = ensureChild(list, index, 'li');
      item.classList.toggle('is-empty', !row.amount && !row.period);
      let label = item.querySelector('span');
      if (!label) {
        label = document.createElement('span');
        item.appendChild(label);
      }
      let amount = item.querySelector('strong');
      if (!amount) {
        amount = document.createElement('strong');
        item.appendChild(amount);
      }
      const period = row.period
        ? `<small>${row.period === 'sekali' ? 'sekali\u00A0bayar' : `per\u00A0${row.period}`}</small>`
        : '';
      label.innerHTML = `${row.label}${period}`;
      setAmount(amount, row.amount, { animate });
    });
  }

  function syncSchemes(level, scheme) {
    const slot = $('[data-price="schemes"]', el.priceCard);
    if (!slot) return;
    const signature = level.installments.map((item) => `${item.id}:${item.name}`).join('|');
    if (slot.dataset.signature !== signature) {
      slot.dataset.signature = signature;
      slot.innerHTML = level.installments.length > 1
        ? `<div class="scheme-tabs" role="tablist" aria-label="Pilih skema cicilan">${level.installments
            .map(
              (item) =>
                `<button type="button" role="tab" aria-selected="${item.id === scheme.id}" class="${item.id === scheme.id ? 'is-active' : ''}" data-scheme="${item.id}">${item.name}</button>`
            )
            .join('')}</div>`
        : `<span class="scheme-label">${scheme.name}</span>`;
    }
    $$('[data-scheme]', slot).forEach((button) => {
      const active = button.dataset.scheme === scheme.id;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    const label = $('.scheme-label', slot);
    if (label) label.textContent = scheme.name;
  }

  function syncInstallments(level, tier, scheme, animate) {
    const box = $('[data-installments]', el.priceCard);
    if (!box) return;
    if (!scheme) {
      box.hidden = true;
      return;
    }
    const resolved =
      window.KanaanPricing?.calculateInstallments && tier && Number.isFinite(Number(tier.total))
        ? window.KanaanPricing.calculateInstallments(scheme, tier.total)
        : scheme;
    box.hidden = false;
    syncSchemes(level, resolved);
    const grid = $('[data-list="payments"]', box);
    const items = resolved.items || [];
    trimChildren(grid, items.length);
    items.forEach((item, index) => {
      const node = ensureChild(grid, index, 'div');
      node.className = 'pay-item';
      if (index === 0) node.classList.add('is-dp');
      node.title = item.note || '';
      let label = node.querySelector('span');
      if (!label) {
        label = document.createElement('span');
        node.appendChild(label);
      }
      let amount = node.querySelector('strong');
      if (!amount) {
        amount = document.createElement('strong');
        node.appendChild(amount);
      }
      label.innerHTML = payLabelMarkup(item, resolved);
      setAmount(amount, item.amount, { animate });
    });
  }

  function renderPriceDetail(animate = true) {
    if (!el.priceCard) return;
    const level = activeLevel();
    const tier = activeTier();
    if (!level || !tier) return;

    const fresh = !el.priceCard.querySelector('[data-price="title"]');
    if (fresh) el.priceCard.innerHTML = priceSkeleton();

    const isFree = tier.uangPangkal && tier.uangPangkal.amount === 0;
    const displayName = isFree ? 'FREE 100%' : tier.name;
    const eyebrow = $('[data-price="eyebrow"]', el.priceCard);
    const title = $('[data-price="title"]', el.priceCard);
    const badges = $('[data-price="badges"]', el.priceCard);
    const components = $('[data-price="components"]', el.priceCard);

    if (eyebrow) eyebrow.textContent = `${level.name} · PSB ${state.data.meta.year}`;
    if (title) title.textContent = displayName;
    if (badges) badges.innerHTML = `${badgeMarkup(tier)}${savingsMarkup(tier)}`;
    if (components) components.textContent = `${(tier.breakdown || []).length} komponen awal`;
    updatePriceWa(level, tier, displayName);

    el.priceCard.setAttribute('aria-busy', 'false');
    setAmount($('#price-value', el.priceCard), tier.total, { animate });
    syncBreakdown(tier, animate);
    syncRecurring(level, animate);
    syncInstallments(level, tier, activeScheme(), animate);

    window.clearTimeout(priceLiveTimer);
    priceLiveTimer = window.setTimeout(() => {
      if (el.priceLive) {
        el.priceLive.textContent = `${level.name}, ${displayName}. Total biaya awal ${money(tier.total)}.`;
      }
    }, reduceMotion() ? 0 : 620);
  }

  function renderAll(animate = true) {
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
    renderPriceDetail(animate);
  }

  function scrollPriceIntoView() {
    if (!el.priceCard) return;
    window.requestAnimationFrame(() => {
      const rect = el.priceCard.getBoundingClientRect();
      const headerHeight = el.header?.offsetHeight || 64;
      if (rect.top >= headerHeight && rect.bottom <= window.innerHeight) return;
      el.priceCard.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
    });
  }

  function selectLevel(levelId) {
    if (!state.data) return;
    if (state.levelId === levelId) {
      scrollPriceIntoView();
      return;
    }
    const previousTier = activeTier();
    const level = state.data.levels.find((item) => item.id === levelId);
    if (!level) return;

    state.levelId = levelId;
    state.tierId = level.tiers.find((tier) => tier.name === previousTier?.name)?.id || defaultTierForLevel(level)?.id;
    state.schemeId = level.installments[0]?.id || null;

    $$('[data-level]', el.levelsGrid).forEach((card) => {
      const active = card.dataset.level === levelId;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', String(active));
    });
    renderLevelTabs();
    renderTierChips();
    renderPriceDetail(true);
    scrollPriceIntoView();
  }

  function selectTier(tierId) {
    const level = activeLevel();
    if (!level || !level.tiers.some((tier) => tier.id === tierId)) return;
    if (state.tierId === tierId) return;
    state.tierId = tierId;
    state.schemeId = level.installments[0]?.id || null;
    renderTierChips();
    renderPriceDetail();
    scrollPriceIntoView();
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
    const sameRevision = Boolean(previousRevision && previousRevision === data.meta.revision);
    state.data = data;

    if (sameRevision) {
      if (data.meta.stale && !state.connectionLost) {
        showToast('Menampilkan data terakhir. Koneksi ke data biaya sedang bermasalah.');
      }
      return;
    }

    const keepLevel = data.levels.find((level) => level.id === previousLevel);
    const level = keepLevel || data.levels[0];
    state.levelId = level.id;

    const currentTier = level.tiers.find((tier) => tier.id === state.tierId);
    state.tierId = currentTier?.id || defaultTierForLevel(level)?.id || level.tiers[0]?.id;
    state.schemeId = level.installments[0]?.id || null;

    if (previousRevision && previousRevision !== data.meta.revision && toast) {
      showToast('Harga terbaru sudah tampil.');
    }
    renderAll(true);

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

  let revealObserver = null;

  function revealVariant(node) {
    if (node.dataset.reveal) return;
    if (node.classList.contains('campus-card') || node.classList.contains('pricing-shell') || node.classList.contains('hero-art')) {
      node.dataset.reveal = 'scale';
    } else if (node.classList.contains('manifesto-copy') || node.classList.contains('faq-list')) {
      node.dataset.reveal = 'left';
    } else if (node.classList.contains('contact-card') || node.classList.contains('pricing-head')) {
      node.dataset.reveal = 'right';
    }
  }

  function observeReveal(nodes) {
    nodes.forEach((node) => {
      if (!node || node.classList.contains('is-visible')) return;
      revealVariant(node);
      if (!revealObserver) {
        node.classList.add('is-visible');
        node.removeAttribute('data-reveal');
      } else {
        revealObserver.observe(node);
      }
    });
  }

  function setupReveal() {
    const nodes = $$('[data-reveal]');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!('IntersectionObserver' in window) || reduce) {
      nodes.forEach((node) => {
        node.classList.add('is-visible');
        node.removeAttribute('data-reveal');
      });
      return;
    }
    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
          window.setTimeout(() => entry.target.removeAttribute('data-reveal'), 1050);
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
    );
    observeReveal(nodes);
  }

  function revealSkipped() {
    $$('[data-reveal]').forEach((node) => {
      const rect = node.getBoundingClientRect();
      if (rect.bottom < 40) {
        node.classList.add('is-visible');
        node.removeAttribute('data-reveal');
      }
    });
  }

  function onScroll() {
    const scrollY = window.scrollY;
    if (el.header) el.header.classList.toggle('is-scrolled', scrollY > 24);
    const height = document.documentElement.scrollHeight - window.innerHeight;
    if (el.progress) el.progress.style.transform = `scaleX(${height > 0 ? Math.min(1, scrollY / height) : 0})`;

    if (el.campusImage) {
      const rect = el.campusImage.getBoundingClientRect();
      const shift = Math.max(-14, Math.min(14, (window.innerHeight / 2 - rect.top - rect.height / 2) * 0.035));
      el.campusImage.style.setProperty('--img-shift', `${shift.toFixed(1)}px`);
    }
    if (el.heroArt) {
      el.heroArt.style.setProperty('--hero-shift', `${Math.min(36, scrollY * 0.055).toFixed(1)}px`);
    }

    const activation = scrollY + window.innerHeight * 0.34;
    let current = '';
    $$('section[id]').forEach((section) => {
      if (section.offsetTop <= activation) current = section.id;
    });
    el.navLinks.forEach((link) => {
      const href = link.getAttribute('href') || '';
      link.classList.toggle('is-active', href === `#${current}`);
    });
    revealSkipped();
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
        if (!tab) return;
        selectLevel(tab.dataset.levelTab);
        window.setTimeout(scrollPriceIntoView, 80);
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
    window.addEventListener('resize', () => {
      onScroll();
      moveLevelIndicator(false);
    }, { passive: true });
  }


  function setupPointerFx() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    document.addEventListener(
      'pointermove',
      (event) => {
        const card = event.target.closest('.level-card, .campus-card, .contact-card, .pricing-shell');
        if (!card) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--pointer-x', `${event.clientX - rect.left}px`);
        card.style.setProperty('--pointer-y', `${event.clientY - rect.top}px`);
      },
      { passive: true }
    );
  }

  function setupFaqMotion() {
    $$('.faq-item').forEach((item) => {
      item.addEventListener('toggle', () => {
        if (!item.open) return;
        const answer = $('.faq-answer', item);
        if (!answer) return;
        answer.classList.remove('is-opening');
        void answer.offsetWidth;
        answer.classList.add('is-opening');
        window.setTimeout(() => answer.classList.remove('is-opening'), 620);
      });
    });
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
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => moveLevelIndicator(false));
    }
    setupPointerFx();
    setupFaqMotion();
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
