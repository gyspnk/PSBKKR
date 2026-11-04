'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const XLSX = require('xlsx');
const { parseBuffer, parseAmount } = require('../lib/sheet');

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
