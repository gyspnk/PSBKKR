'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const XLSX = require('xlsx');
const { parseBuffer, parseAmount, calculateInstallments } = require('../lib/sheet');

const fixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'psb.xlsx'));

function pricing() {
  return parseBuffer(fixture);
}

test('parseAmount handles Indonesian formatted rupiah and decimals', () => {
  assert.equal(parseAmount('Rp 1,710,000'), 1710000);
  assert.equal(parseAmount('Rp5,292,500.0'), 5292500);
  assert.equal(parseAmount(' Rp 685,000 '), 685000);
  assert.equal(parseAmount('FREE 100%'), 0);
  assert.equal(parseAmount(''), null);
});

test('reads all five levels and the PSB year', () => {
  const data = pricing();
  assert.equal(data.meta.year, '2027/2028');
  assert.equal(data.meta.levelCount, 5);
  assert.deepEqual(
    data.levels.map((level) => level.sheetName),
    ['PG', 'TK A', 'TK B', 'SD', 'SMP'],
  );
});

test('PG is free on uang pangkal and keeps its initial fees', () => {
  const pg = pricing().levels.find((level) => level.sheetName === 'PG');
  assert.equal(pg.tiers.length, 1);
  assert.equal(pg.tiers[0].uangPangkal.amount, 0);
  assert.equal(pg.tiers[0].total, 1710000);
  assert.equal(pg.tiers[0].badge, 'Uang pangkal FREE 100%');
  assert.equal(pg.recurring.find((item) => item.key === 'sekolah').amount, 685000);
  assert.equal(pg.recurring.find((item) => item.key === 'seragam').period, 'sekali');
});

test('TK tiers, discounts, savings, and installments are parsed', () => {
  const tk = pricing().levels.find((level) => level.sheetName === 'TK A');
  assert.equal(tk.tiers.length, 3);
  assert.equal(tk.tiers[0].total, 4510000);
  assert.equal(tk.tiers[2].total, 8710000);
  assert.equal(tk.tiers[0].savings, 4200000);
  assert.match(tk.tiers[0].badge, /60%/);
  assert.equal(tk.installments.length, 1);
  assert.equal(tk.installments[0].items[0].amount, 1353000);
});

test('SD expands merged wave headers into eight distinct packages', () => {
  const sd = pricing().levels.find((level) => level.sheetName === 'SD');
  assert.equal(sd.tiers.length, 8);
  assert.equal(sd.tiers[0].name, 'Gel Early Bird Internal');
  assert.equal(sd.tiers[2].name, 'Gel Khusus Eksternal');
  assert.equal(sd.tiers[0].total, 5030000);
  assert.equal(sd.tiers[7].total, 9280000);
  assert.equal(sd.recurring.find((item) => item.key === 'buku').amount, 1230500);
});

test('SMP exposes only the current DP 30% scheme with percentages', () => {
  const smp = pricing().levels.find((level) => level.sheetName === 'SMP');
  assert.equal(smp.installments.length, 1);
  assert.equal(smp.installments[0].name, 'DP 30%');
  assert.equal(smp.installments[0].total, 5292500);
  assert.equal(smp.installments[0].items.length, 4);
  assert.deepEqual(
    smp.installments[0].items.map((item) => item.percent),
    [30, 20, 25, 25],
  );
});

test('a changed cell changes the generated total (live-data contract)', () => {
  const workbook = XLSX.read(fixture, { type: 'buffer' });
  workbook.Sheets['TK A'].B6 = { t: 'n', v: 2000000 };
  workbook.Sheets['TK A'].B10 = { t: 'n', v: 3710000 };
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  const changed = parseBuffer(buffer).levels.find((level) => level.sheetName === 'TK A');
  assert.equal(changed.tiers[0].total, 3710000);
  assert.equal(changed.tiers[0].breakdown.find((fee) => fee.key === 'uangPangkal').amount, 2000000);
});

test('calculateInstallments adapts SD and SMP schemes to every tier total', () => {
  const data = pricing();
  for (const sheetName of ['TK A', 'TK B', 'SD', 'SMP']) {
    const level = data.levels.find((item) => item.sheetName === sheetName);
    const scheme = level.installments[0];
    assert.ok(scheme, `${sheetName} should have an installment scheme`);
    for (const tier of level.tiers) {
      const calculated = calculateInstallments(scheme, tier.total);
      assert.equal(calculated.total, tier.total);
      const sum = calculated.items.reduce((acc, item) => acc + item.amount, 0);
      assert.equal(sum, tier.total, `${sheetName} ${tier.name} installment sum must equal tier total`);
      assert.equal(calculated.items[0].amount, Math.round(tier.total * 0.3));
    }
  }

  const sd = data.levels.find((item) => item.sheetName === 'SD');
  const sdYearEndInternal = sd.tiers.find((tier) => /year end internal/i.test(tier.name));
  const sdCalc = calculateInstallments(sd.installments[0], sdYearEndInternal.total);
  assert.deepEqual(
    sdCalc.items.map((item) => item.amount),
    [1932000, 1288000, 1610000, 1610000],
  );

  const smp = data.levels.find((item) => item.sheetName === 'SMP');
  const smpYearEndInternal = smp.tiers.find((tier) => /year end internal/i.test(tier.name));
  const smpCalc = calculateInstallments(smp.installments[0], smpYearEndInternal.total);
  assert.deepEqual(
    smpCalc.items.map((item) => item.amount),
    [2010750, 1340500, 1675625, 1675625],
  );
});

test('parseInstallments repairs stale sheet installment amounts against Total Biaya', () => {
  const workbook = XLSX.read(fixture, { type: 'buffer' });
  // Simulate live SD sheet where Total Biaya was updated to 6,440,000 while DP stayed at 1,509,000.
  workbook.Sheets.SD.B17 = { t: 'n', v: 6440000 };
  workbook.Sheets.SD.B18 = { t: 'n', v: 1509000 };
  workbook.Sheets.SD.B19 = { t: 'n', v: 1288000 };
  workbook.Sheets.SD.B20 = { t: 'n', v: 1610000 };
  workbook.Sheets.SD.B21 = { t: 'n', v: 1610000 };
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  const sd = parseBuffer(buffer).levels.find((level) => level.sheetName === 'SD');
  assert.equal(sd.installments[0].total, 6440000);
  assert.deepEqual(
    sd.installments[0].items.map((item) => item.amount),
    [1932000, 1288000, 1610000, 1610000],
  );
});
