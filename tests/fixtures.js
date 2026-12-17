// Test fixtures for seats.js.
'use strict';

// Row 1 of showing 1141-88299 exactly as GET /api/v1/seat-plan/1141/88299
// returned it on 2026-12-17 (fields the finder doesn't use are left out).
function s(columnIndex, id, status, extra) {
  return Object.assign({ columnIndex: columnIndex, id: id, status: status, seatsInGroup: [], doubleSeatId: '' }, extra || {});
}
exports.realRow1 = {
  rows: [{
    physicalName: '1',
    seats: [
      s(0, '16', 0), s(1, '15', 0), s(2, '14', 0), s(3, '13', 0),
      s(7, 'R4', 3), s(8, 'R3', 3),
      s(9, '12', 0), s(10, '11', 0), s(11, '10', 1),
      s(12, '9', 0), s(13, '8', 0), s(14, '7', 0), s(15, '6', 0), s(16, '5', 0),
      s(17, 'R2', 3), s(18, 'R1', 3),
      s(22, '4', 0), s(23, '3', 0), s(24, '2', 0), s(25, '1', 0)
    ]
  }]
};

/**
 * Build a seat plan from a text map like the ones saved in doom-seats/raw:
 * F free, X taken, W/w wheelchair, L free love-seat pair, l taken love-seat pair, V free VIP seat, v taken VIP seat, _ gap.
 * Seats are numbered right to left, as Cineplexx numbers them.
 */
exports.fromTextMap = function (lines) {
  return {
    rows: lines.map(function (line) {
      var m = line.match(/^R(\w+):\s*(.*)$/);
      var name = m[1];
      // A love seat letter (L/l) stands for a pair: two seats side by side.
      var cells = [];
      m[2].split('').forEach(function (c) {
        if (c === 'L' || c === 'l') { cells.push(c + '<', c + '>'); } else { cells.push(c); }
      });
      var n = cells.filter(function (c) { return c !== '_'; }).length, seats = [];
      cells.forEach(function (cell, col) {
        var c = cell[0];
        if (c === '_') return;
        var status = (c === 'F' || c === 'L' || c === 'V') ? 0 : (c === 'W' || c === 'w') ? 3 : 1;
        var love = (c === 'L' || c === 'l');
        var vip = (c === 'V' || c === 'v');
        var pair = love ? (cell[1] === '<' ? [col, col + 1] : [col - 1, col]) : [];
        var icon = status === 3 ? 39 : status === 1 ? (love ? 36 : 1) : vip ? 40 : love ? 33 : 0;
        seats.push({ columnIndex: col, id: String(n--), status: status,
          seatsInGroup: pair, doubleSeatId: love ? pair.join('-') : '',
          seatIconId: icon, areaCategoryCode: vip ? '0000000002' : '0000000001' });
      });
      return { physicalName: name, seats: seats };
    })
  };
};
