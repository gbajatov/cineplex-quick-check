'use strict';
const test = require('node:test');
const assert = require('node:assert');
const CQC = require('../seats.js');
const fx = require('./fixtures.js');

test('parseRows handles ranges, lists and blanks', () => {
  assert.strictEqual(CQC.parseRows(''), null);
  assert.strictEqual(CQC.parseRows('   '), null);
  assert.deepStrictEqual([...CQC.parseRows('5-7, 10')], ['5', '6', '7', '10']);
  assert.deepStrictEqual([...CQC.parseRows('9-8')], ['8', '9']);
});

test('real row 1 of 1141-88299: aisles, wheelchair spaces and a sold seat split the row', () => {
  const blocks = CQC.findBlocks(fx.realRow1, { minSeats: 2, maxSeats: 4 });
  assert.deepStrictEqual(blocks.map(b => b.seats.join(',')), [
    '16,15,14,13', '12,11', '9,8,7,6,5', '4,3,2,1'
  ]);
  assert.deepStrictEqual(blocks.map(b => b.fits), [4, 2, 4, 4]);
});

test('min seats filters out short blocks', () => {
  const blocks = CQC.findBlocks(fx.realRow1, { minSeats: 5, maxSeats: 6 });
  assert.deepStrictEqual(blocks.map(b => b.seats.join(',')), ['9,8,7,6,5']);
  assert.strictEqual(blocks[0].fits, 5);
});

test('row filter keeps only preferred rows', () => {
  const plan = fx.fromTextMap([
    'R1: FFFF___WWFFFFFXFFWW___FFFF',
    'R8: ___FFF____XXXXXXXXF__FFF__',
    'R11: ___FFF__FFFFXXXXFFF__FFF__'
  ]);
  const blocks = CQC.findBlocks(plan, { minSeats: 3, maxSeats: 4, rows: CQC.parseRows('8-11') });
  assert.ok(blocks.every(b => b.row === '8' || b.row === '11'));
  // Row 8: FFF | XXXXXXXX F | FFF  -> two blocks of 3. Row 11: FFF | FFFF XXXX FFF | FFF -> 3,4,3,3
  assert.deepStrictEqual(blocks.map(b => `${b.row}:${b.size}`), ['8:3', '8:3', '11:3', '11:4', '11:3', '11:3']);
});

test('love seats are flagged, sold love seats break a block', () => {
  const plan = fx.fromTextMap(['R6: LFF__lXXXXXXXXXXl__FFL']);
  const blocks = CQC.findBlocks(plan, { minSeats: 2, maxSeats: 2 });
  assert.deepStrictEqual(blocks.map(b => [b.size, b.loveSeats]), [[3, true], [3, true]]);
});

test('countSeats leaves wheelchair spaces out', () => {
  assert.deepStrictEqual(CQC.countSeats(fx.realRow1), { free: 15, total: 16 });
});

test('splitShowtime keeps the cinema clock', () => {
  assert.deepStrictEqual(CQC.splitShowtime('2026-12-17T17:00:00+01:00'), { date: '2026-12-17', time: '17:00' });
});
