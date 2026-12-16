(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('xlsx'));
  else root.KanaanPricing = factory(root.XLSX);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (XLSX) {
'use strict';

const SHEET_ID = '1s7ZDikVp7EdQbaVtmUH-UaM1LWG5mgTc9gkTiLBLpg0';
const SOURCE_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit?usp=sharing`;
const ENV_EXPORT =
  typeof process !== 'undefined' && process.env ? process.env.PSB_SHEET_EXPORT_URL : null;
const EXPORT_URL = ENV_EXPORT || `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=xlsx`;

const LEVEL_META = {
  PG: {
    name: 'Playgroup',
    fullName: 'Playgroup',
    tagline: 'Langkah pertama',
    description: 'Ruang aman untuk rasa ingin tahu pertama, bermain, dan bertumbuh bersama.',
    icon: 'sprout',
    accent: 'lime',
  },
  'TK A': {
    name: 'TK A',
    fullName: 'Taman Kanak-kanak A',
    tagline: 'Mulai berpetualang',
    description: 'Belajar melalui bermain, bercerita, dan bersosialisasi dengan gembira.',
    icon: 'blocks',
    accent: 'gold',
  },
  'TK B': {
    name: 'TK B',
    fullName: 'Taman Kanak-kanak B',
    tagline: 'Siap melangkah',
    description: 'Menyiapkan kepercayaan diri dan kebiasaan baik sebelum masuk sekolah dasar.',
    icon: 'sun',
    accent: 'coral',
  },
  SD: {
    name: 'SD',
    fullName: 'Sekolah Dasar',
    tagline: 'Fondasi yang kuat',
    description: 'Akademik, karakter, dan iman bertumbuh seimbang dalam lingkungan yang suportif.',
    icon: 'book',
    accent: 'teal',
  },
  SMP: {
    name: 'SMP',
    fullName: 'Sekolah Menengah Pertama',
    tagline: 'Berpikir, berkarya',
    description: 'Berpikir kritis, berkarakter, dan siap melangkah ke jenjang berikutnya.',
    icon: 'compass',
    accent: 'navy',
  },
};

const INITIAL_ROWS = [
  { key: 'uangPangkal', label: 'Uang Pangkal', match: /^uang pangkal\b/ },
  { key: 'perlengkapan', label: 'Perlengkapan', match: /^perlengkapan\b/ },
  { key: 'kegiatan', label: 'Kegiatan', match: /^kegiatan\b/ },
  { key: 'form', label: 'Form + Meterai', match: /^form\b/ },
];

const RECURRING_ROWS = [
  { key: 'sekolah', label: 'Uang Sekolah', match: /^uang sekolah\b/, period: 'bulan' },
  { key: 'ekskul', label: 'Uang Ekskul', match: /^uang ekskul\b/, period: 'tahun' },
  { key: 'seragam', label: 'Uang Seragam', match: /^uang seragam\b/, period: 'sekali' },
  { key: 'buku', label: 'Uang Buku Paket', match: /^uang buku\b/, period: 'tahun' },
];

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const norm = (value) =>
  clean(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const slug = (value) =>
  clean(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function parseAmount(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  const text = clean(value);
  if (!text) return null;
  if (/free|gratis/i.test(text)) return 0;
  let numeric = text.replace(/[^\d.,-]/g, '');
  if (!numeric) return null;
  if (numeric.includes(',') && numeric.includes('.')) {
    numeric = numeric.replace(/,/g, '');
  } else if (numeric.includes(',')) {
    const parts = numeric.split(',');
    numeric = parts.length === 2 && parts[1].length <= 2 ? parts.join('.') : numeric.replace(/,/g, '');
  }
  const amount = Number.parseFloat(numeric);
  return Number.isFinite(amount) ? Math.round(amount) : null;
}

function isBlankRow(row) {
  return !row || row.every((cell) => clean(cell) === '');
}

function trimRows(rows) {
  let end = rows.length;
  while (end > 0 && isBlankRow(rows[end - 1])) end -= 1;
  return rows.slice(0, end);
}

function rowValue(row, index) {
  return row && index < row.length ? row[index] : '';
}

function findHeaderRow(rows, uangPangkalIndex) {
  for (let i = uangPangkalIndex - 1; i >= 0; i -= 1) {
    if (/^rincian\b/i.test(clean(rows[i][0]))) return i;
  }
  return Math.max(0, uangPangkalIndex - 3);
}

function findDiscountRow(rows, headerIndex, uangPangkalIndex) {
  for (let i = uangPangkalIndex - 1; i > headerIndex; i -= 1) {
    const row = rows[i] || [];
    const label = norm(row[0]);
    if (label === 'diskon up' || label === 'diskon uang pangkal') return i;
    if (!label && row.slice(1).some((cell) => /%/.test(clean(cell)))) return i;
  }
  return -1;
}

function uniqueLabel(label, seen) {
  const base = label || 'Paket';
  if (!seen[base]) {
    seen[base] = 1;
    return base;
  }
  seen[base] += 1;
  return `${base} ${seen[base]}`;
}

function buildTierLabels(rows, headerIndex, uangPangkalIndex, maxCol) {
  const headerRow = rows[headerIndex] || [];
  const subRow = rows[headerIndex + 1] || [];
  const dataEnd = uangPangkalIndex;

  let base = '';
  const columns = [];

  for (let col = 1; col <= maxCol; col += 1) {
    const header = clean(rowValue(headerRow, col));
    const sub = clean(rowValue(subRow, col));
    if (header) base = header;
    if (!header && !sub) continue;

    let hasData = false;
    for (let r = uangPangkalIndex; r <= dataEnd + 6 && r < rows.length; r += 1) {
      if (clean(rowValue(rows[r], col)) !== '') {
        hasData = true;
        break;
      }
    }
    if (!hasData) continue;

    let label = base;
    if (sub && !new RegExp(`\\b${sub}\\b`, 'i').test(base)) label = `${base} ${sub}`;
    columns.push({ col, label: clean(label) || `Paket ${columns.length + 1}` });
  }

  if (!columns.length) {
    columns.push({ col: 1, label: '' });
  }

  const seen = {};
  return columns.map((item) => ({ ...item, label: uniqueLabel(item.label, seen) }));
}

function calculateInstallments(scheme, targetTotal) {
  if (!scheme || !Array.isArray(scheme.items) || !scheme.items.length) return scheme || null;
  const total = Number(targetTotal);
  if (!Number.isFinite(total) || total <= 0) return scheme;

  const baseTotal =
    Number(scheme.total) ||
    scheme.items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const weights = scheme.items.map((item) => {
    const pct = item.percent !== null && item.percent !== undefined ? Number(item.percent) : NaN;
    if (Number.isFinite(pct) && pct >= 0) return pct;
    const amt = Number(item.amount);
    if (Number.isFinite(amt) && amt >= 0 && baseTotal > 0) return (amt / baseTotal) * 100;
    return NaN;
  });

  if (weights.some((weight) => !Number.isFinite(weight))) return scheme;
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  if (weightSum <= 0) return scheme;

  const roundedTotal = Math.round(total);
  let running = 0;
  const items = scheme.items.map((item, index) => {
    const isLast = index === scheme.items.length - 1;
    const amount = isLast
      ? Math.max(0, roundedTotal - running)
      : Math.round((roundedTotal * weights[index]) / weightSum);
    running += amount;
    const hasPercent =
      item.percent !== null && item.percent !== undefined && Number.isFinite(Number(item.percent));
    return {
      ...item,
      amount,
      percent: hasPercent
        ? Number(item.percent)
        : Math.round((weights[index] / weightSum) * 1000) / 10,
    };
  });

  return {
    ...scheme,
    total: roundedTotal,
    items,
  };
}

function parseInstallments(rows) {
  const starts = [];
  rows.forEach((row, index) => {
    if (norm(row[0]).startsWith('skema cicilan')) starts.push(index);
  });

  const schemes = [];
  starts.forEach((start, index) => {
    const end = index + 1 < starts.length ? starts[index + 1] : rows.length;
    const block = rows.slice(start + 1, end);
    const items = [];
    let total = null;
    let blankRun = 0;

    for (const row of block) {
      if (isBlankRow(row)) {
        blankRun += 1;
        if (blankRun >= 2) break;
        continue;
      }
      blankRun = 0;
      const label = clean(row[0]);
      const amount = parseAmount(rowValue(row, 1));
      const note = clean(rowValue(row, 2));
      if (!label) continue;
      if (norm(label).startsWith('total biaya')) {
        total = amount;
        continue;
      }
      if (amount === null) continue;
      const percentMatch = label.match(/\((\d+(?:[.,]\d+)?)\s*%\)/);
      items.push({
        label,
        amount,
        note: note || null,
        percent: percentMatch ? Number(percentMatch[1].replace(',', '.')) : null,
      });
    }

    if (!items.length) return;
    const dp = items[0];
    const schemeTotal = total ?? items.reduce((sum, item) => sum + item.amount, 0);
    if (schemeTotal) {
      items.forEach((item) => {
        if (item.percent === null) {
          item.percent = Math.round((item.amount / schemeTotal) * 1000) / 10;
        }
      });
    }
    const schemeName = dp.percent ? `DP ${dp.percent}%` : `Skema ${schemes.length + 1}`;
    const rawScheme = {
      id: slug(schemeName) || `skema-${schemes.length + 1}`,
      name: schemeName,
      total: schemeTotal || total,
      items,
    };
    schemes.push(schemeTotal ? calculateInstallments(rawScheme, schemeTotal) : rawScheme);
  });

  // DP 20% sudah tidak ada di dokumen PSB; jangan tampilkan data lama.
  return schemes.filter((scheme) => !/^dp\s*20\s*%/i.test(scheme.name));
}

function parseSheet(sheetName, rowsInput) {
  const rows = trimRows(rowsInput);
  if (!rows.length || rows.every(isBlankRow)) return null;

  const title = clean(rowValue(rows[0], 0)) || sheetName;
  const yearMatch = rows
    .slice(0, 4)
    .map((row) => row.join(' '))
    .join(' ')
    .match(/PSB\s*(\d{4}\s*\/\s*\d{4})/i);
  const year = yearMatch ? yearMatch[1].replace(/\s+/g, '') : null;

  const uangPangkalIndex = rows.findIndex((row) => INITIAL_ROWS[0].match.test(norm(row[0])));
  if (uangPangkalIndex === -1) {
    return { sheetName, title, year, skipped: true, reason: 'Baris "Uang Pangkal" tidak ditemukan.' };
  }

  const headerIndex = findHeaderRow(rows, uangPangkalIndex);
  const maxCol = rows.reduce((max, row) => Math.max(max, row.length - 1), 0);
  let tierColumns = buildTierLabels(rows, headerIndex, uangPangkalIndex, maxCol);
  const discountIndex = findDiscountRow(rows, headerIndex, uangPangkalIndex);

  const firstRecurringIndex = rows.findIndex(
    (row, index) => index > uangPangkalIndex && RECURRING_ROWS[0].match.test(norm(row[0])),
  );
  const initialEnd = firstRecurringIndex === -1 ? rows.length : firstRecurringIndex;
  const totalIndex = rows.findIndex(
    (row, index) => index > uangPangkalIndex && index < initialEnd && /^total\b/.test(norm(row[0])),
  );

  const initialRows = INITIAL_ROWS.map((definition) => {
    const index = rows.findIndex(
      (row, rowIndex) =>
        rowIndex >= uangPangkalIndex && rowIndex < initialEnd && definition.match.test(norm(row[0])),
    );
    return { ...definition, index };
  });

  if (uangPangkalIndex >= 0 && tierColumns.length === 1 && !tierColumns[0].label) {
    const freeText = clean(rowValue(rows[uangPangkalIndex], tierColumns[0].col));
    tierColumns[0].label = /free|gratis/i.test(freeText) ? freeText : 'Reguler';
  }

  const tiers = [];
  for (const column of tierColumns) {
    const breakdown = [];
    let uangPangkal = null;

    for (const definition of initialRows) {
      if (definition.index === -1) continue;
      const raw = rowValue(rows[definition.index], column.col);
      const text = clean(raw);
      if (!text) continue;
      const amount = parseAmount(raw);
      if (amount === null) continue;
      const fee = {
        key: definition.key,
        label: definition.label,
        amount,
      };
      if (/free|gratis/i.test(text)) fee.note = text;
      if (definition.key === 'uangPangkal') uangPangkal = fee;
      breakdown.push(fee);
    }

    if (!breakdown.length) continue;

    let total = totalIndex === -1 ? null : parseAmount(rowValue(rows[totalIndex], column.col));
    const calculated = breakdown.reduce((sum, fee) => sum + fee.amount, 0);
    if (total === null || total === 0) total = calculated;
    if (!total) continue;

    const discountText = discountIndex === -1 ? null : clean(rowValue(rows[discountIndex], column.col));
    const isFree = uangPangkal ? uangPangkal.amount === 0 : false;
    let badge = null;
    if (isFree) badge = 'Uang pangkal FREE 100%';
    else if (discountText) badge = `Diskon UP ${discountText}`;

    tiers.push({
      id: `${slug(column.label) || 'paket'}-${tiers.length + 1}`,
      name: column.label || `Paket ${tiers.length + 1}`,
      badge,
      discount: discountText ? discountText : isFree ? '100%' : null,
      total,
      calculatedTotal: calculated,
      uangPangkal,
      breakdown,
      isFirst: tiers.length === 0,
    });
  }

  if (!tiers.length) {
    return { sheetName, title, year, skipped: true, reason: 'Tidak ada nominal biaya yang bisa dibaca.' };
  }

  const normalTier = [...tiers].reverse().find((tier) => /normal/i.test(tier.name));
  if (normalTier) {
    for (const tier of tiers) {
      if (tier !== normalTier && normalTier.total > tier.total) {
        tier.savings = normalTier.total - tier.total;
      }
    }
  }
  tiers.forEach((tier) => {
    delete tier.isFirst;
  });

  const recurring = [];
  for (const definition of RECURRING_ROWS) {
    const index = rows.findIndex(
      (row, rowIndex) => rowIndex >= initialEnd - 1 && definition.match.test(norm(row[0])),
    );
    if (index === -1) continue;
    const amount = parseAmount(rowValue(rows[index], 1));
    if (amount === null) continue;
    const label = clean(rows[index][0]);
    const rawPeriod = clean(rowValue(rows[index], 2)) || clean(rowValue(rows[index], 3));
    const period = definition.key === 'seragam' ? 'sekali' : /bulan/i.test(rawPeriod) ? 'bulan' : /tahun/i.test(rawPeriod) ? 'tahun' : definition.period;
    const estimated = /estimasi/i.test(label);
    recurring.push({
      key: definition.key,
      label: estimated ? `${definition.label} (estimasi)` : definition.label,
      amount,
      period,
      estimated,
    });
  }

  const meta = LEVEL_META[sheetName] || {};
  const level = {
    id: slug(sheetName),
    sheetName,
    name: meta.name || sheetName,
    fullName: meta.fullName || sheetName,
    tagline: meta.tagline || 'Jenjang pendidikan',
    description: meta.description || title,
    icon: meta.icon || 'book',
    accent: meta.accent || 'teal',
    year,
    title,
    tiers,
    recurring,
    installments: parseInstallments(rows),
  };

  const startingTier = tiers.reduce((best, tier) => (tier.total < best.total ? tier : best), tiers[0]);
  level.startingTotal = startingTier.total;
  level.startingTier = startingTier.name;
  const withUangPangkal = tiers.filter((tier) => tier.uangPangkal);
  if (withUangPangkal.length) {
    const lowest = withUangPangkal.reduce(
      (best, tier) => (tier.uangPangkal.amount < best.uangPangkal.amount ? tier : best),
      withUangPangkal[0],
    );
    level.startingUangPangkal = lowest.uangPangkal.amount;
    level.startingUangPangkalTier = lowest.name;
  }

  return level;
}

function revisionOf(payload) {
  const text = JSON.stringify(payload);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function buildPricing(workbook) {
  const levels = [];
  const warnings = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) continue;
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });
    try {
      const level = parseSheet(sheetName, rows);
      if (!level) continue;
      if (level.skipped) {
        warnings.push(`${sheetName}: ${level.reason}`);
        continue;
      }
      if (!level.tiers.length) continue;
      levels.push(level);
    } catch (error) {
      warnings.push(`${sheetName}: ${error.message}`);
    }
  }

  const order = ['PG', 'TK A', 'TK B', 'SD', 'SMP'];
  levels.sort((a, b) => {
    const ai = order.indexOf(a.sheetName);
    const bi = order.indexOf(b.sheetName);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  if (!levels.length) {
    throw new Error('Tidak ada data biaya yang bisa dibaca dari spreadsheet.');
  }

  const years = levels.map((level) => level.year).filter(Boolean);
  const year = years.sort(
    (a, b) => years.filter((value) => value === b).length - years.filter((value) => value === a).length,
  )[0] || '2027/2028';

  const allTiers = levels.flatMap((level) => level.tiers);
  const startingTier = allTiers.reduce((best, tier) => (tier.total < best.total ? tier : best), allTiers[0]);
  const startingLevel = levels.find((level) => level.tiers.includes(startingTier));
  const freeTier = allTiers.find((tier) => tier.uangPangkal && tier.uangPangkal.amount === 0);
  const freeLevel = freeTier ? levels.find((level) => level.tiers.includes(freeTier)) : null;
  const revision = revisionOf({ year, levels: levels.map(({ id, tiers, recurring, installments }) => ({ id, tiers, recurring, installments })) });

  return {
    meta: {
      school: 'Sekolah Kristen Kanaan Kubu Raya',
      year,
      sourceUrl: SOURCE_URL,
      sheetId: SHEET_ID,
      revision,
      levelCount: levels.length,
      startingTotal: startingTier.total,
      startingLevel: startingLevel ? startingLevel.name : null,
      startingTier: startingTier.name,
      freeLevel: freeLevel ? freeLevel.name : null,
      freeTier: freeTier ? freeTier.name : null,
      warnings,
    },
    levels,
  };
}

async function fetchWorkbookBuffer() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${EXPORT_URL}&cachebust=${Date.now()}`, {
      headers: { 'user-agent': 'PSB-Kanaan-Website/1.0' },
      signal: controller.signal,
      redirect: 'follow',
    });
    if (!response.ok) {
      throw new Error(`Google Sheets membalas HTTP ${response.status}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 1000) throw new Error('File spreadsheet terlalu kecil / tidak valid.');
    return buffer;
  } finally {
    clearTimeout(timeout);
  }
}

async function getLivePricing() {
  const buffer = await fetchWorkbookBuffer();
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const pricing = buildPricing(workbook);
  pricing.meta.fetchedAt = new Date().toISOString();
  pricing.meta.stale = false;
  return pricing;
}

function parseBuffer(buffer) {
  const isNodeBuffer = typeof Buffer !== 'undefined' && Buffer.isBuffer(buffer);
  const workbook = XLSX.read(buffer, { type: isNodeBuffer ? 'buffer' : 'array', cellDates: false });
  const pricing = buildPricing(workbook);
  pricing.meta.fetchedAt = new Date().toISOString();
  pricing.meta.stale = false;
  return pricing;
}

return {
  SHEET_ID,
  SOURCE_URL,
  EXPORT_URL,
  LEVEL_META,
  getLivePricing,
  parseBuffer,
  buildPricing,
  parseSheet,
  parseAmount,
  calculateInstallments,
};
});
