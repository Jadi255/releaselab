const test = require('node:test'), assert = require('node:assert'), XLSX = require('xlsx');
const { cleanRows } = require('../src/core/util');
test('exported workbook has no NaN or Infinity cells (Excel would repair the file)', () => {
  const rows = cleanRows([['a', 'b', 'c', 'd'], ['x', NaN, Infinity, -Infinity], ['y', 1.5, undefined, true]]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'S');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const f = require('path').join(require('os').tmpdir(), 'rl-export-test.xlsx'); require('fs').writeFileSync(f, buf);
  const xml = require('child_process').execSync(`unzip -p ${f} xl/worksheets/sheet1.xml`).toString();
  assert.ok(!/NaN|Infinity/.test(xml)); assert.ok(/1\.5/.test(xml));
});
