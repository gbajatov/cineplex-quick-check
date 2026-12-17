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
 * F free, X taken, W/w wheelchair, L free love seat, l taken love seat, _ gap.
 * Seats are numbered right to left, as Cineplexx numbers them.
 */
exports.fromTextMap = function (lines) {
  return {
    rows: lines.map(function (line) {
      var m = line.match(/^R(\w+):\s*(.*)$/);
      var name = m[1], cells = m[2].split('');
      var seatCount = cells.filter(function (c) { return c !== '_'; }).length;
      var n = seatCount, seats = [];
      cells.forEach(function (c, col) {
        if (c === '_') return;
        var status = (c === 'F' || c === 'L') ? 0 : (c === 'W' || c === 'w') ? 3 : 1;
        var love = (c === 'L' || c === 'l');
        seats.push({ columnIndex: col, id: String(n--), status: status,
          seatsInGroup: love ? [col, col + 1] : [], doubleSeatId: love ? 'x' : '' });
      });
      return { physicalName: name, seats: seats };
    })
  };
};
