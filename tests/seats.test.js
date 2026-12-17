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
  assert.deepStrictEqual(blocks.map(b => [b.size, b.loveSeats]), [[4, true], [4, true]]);
  assert.deepStrictEqual(blocks[0].detail.map(d => d.half), ['left', 'right', '', '']);
});

test('countSeats leaves wheelchair spaces out', () => {
  const c = CQC.countSeats(fx.realRow1);
  assert.deepStrictEqual([c.free, c.total], [15, 16]);
});

test('splitShowtime keeps the cinema clock', () => {
  assert.deepStrictEqual(CQC.splitShowtime('2026-12-17T17:00:00+01:00'), { date: '2026-12-17', time: '17:00' });
});

test('seat types: love seats, VIP area and plain seats', () => {
  // VIP area is found from free VIP seats; the sold VIP seat (v) still counts as VIP by its area code.
  const plan = fx.fromTextMap(['R1: FFLFF', 'R2: VVvVV_FF']);
  const types = r => CQC.findBlocks(plan, { minSeats: 1, maxSeats: 9, types: r ? new Set(r) : null })
    .map(b => b.row + ':' + b.detail.map(d => d.type[0]).join(''));
  assert.deepStrictEqual(types(null), ['1:ssllss', '2:vv', '2:vv', '2:ss']);
  assert.deepStrictEqual(types(['love']), ['1:ll']);
  assert.deepStrictEqual(types(['vip']), ['2:vv', '2:vv']);
  assert.deepStrictEqual(types(['single']), ['1:ss', '1:ss', '2:ss']);
  assert.deepStrictEqual(types(['single', 'love']), ['1:ssllss', '2:ss']);
  const c = CQC.countSeats(plan);
  assert.deepStrictEqual(c.byType.vip, { free: 4, total: 5 });
  assert.deepStrictEqual(c.byType.love, { free: 2, total: 2 });
});

test('real VIP seats: icon 40 in area 0000000002 (Screen 6 rows 8-13)', () => {
  const seat = { id: '7', status: 0, seatStyle: 0, seatsInGroup: [], doubleSeatId: '', seatIconId: 40, areaCategoryCode: '0000000002', columnIndex: 16 };
  assert.strictEqual(CQC.seatType(seat, {}), 'vip');
  const loveHalf = { id: '16', status: 1, seatStyle: 3, seatsInGroup: [8, 9], doubleSeatId: '8-9', seatIconId: 37, areaCategoryCode: '0000000001' };
  assert.strictEqual(CQC.seatType(loveHalf, {}), 'love');
});

test('projectionTags reads the first technologies list', () => {
  assert.deepStrictEqual(CQC.projectionTags({ technologies: [['3D', 'INFINITY VISION'], []] }), ['3D', 'INFINITY VISION']);
  assert.deepStrictEqual(CQC.projectionTags({}), []);
});
