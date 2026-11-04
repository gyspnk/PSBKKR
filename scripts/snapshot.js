'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { getLivePricing } = require('../lib/sheet');

(async () => {
  const pricing = await getLivePricing();
  const output = path.join(__dirname, '..', 'data', 'fallback.json');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, `${JSON.stringify(pricing, null, 2)}\n`);
  console.log(`Snapshot ${pricing.meta.levelCount} jenjang -> ${output}`);
  console.log(`Revisi ${pricing.meta.revision}, tahun ${pricing.meta.year}`);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
