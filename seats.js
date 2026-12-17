/* Seat-finding logic for cineplex-quick-check. Pure functions, no network.
 * Works in the browser (window.CQC) and in Node (module.exports). */
(function (root) {
  'use strict';

  // Seat status codes in the Cineplexx seat plan:
  // 0 = free, 1 = sold/taken, 3 = wheelchair space. Anything else counts as taken.
  var FREE = 0;
  var WHEELCHAIR = 3;

  /** Parse "5-9, 12" into a Set of row names ("5","6",...,"12"). Empty => null (any row). */
  function parseRows(text) {
    if (!text || !String(text).trim()) return null;
    var out = new Set();
    String(text).split(/[\s,;]+/).forEach(function (part) {
      if (!part) return;
      var m = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (m) {
        var a = parseInt(m[1], 10), b = parseInt(m[2], 10);
        if (a > b) { var t = a; a = b; b = t; }
        for (var i = a; i <= b; i++) out.add(String(i));
      } else {
        out.add(part.trim().toUpperCase());
      }
    });
    return out.size ? out : null;
  }

  function isLoveSeat(seat) {
    return !!(seat.doubleSeatId || (seat.seatsInGroup && seat.seatsInGroup.length));
  }

  /**
   * Find blocks of side-by-side free seats in one seat plan.
   * Seats are side by side when they are in the same row and their columnIndex
   * values follow each other with no gap (a gap is an aisle or a missing seat).
   * Returns [{row, seats:[seat numbers left to right], size, fits, loveSeats}]
   * where size >= minSeats and fits = min(size, maxSeats).
   */
  function findBlocks(plan, opts) {
    opts = opts || {};
    var minSeats = Math.max(1, opts.minSeats || 1);
    var maxSeats = Math.max(minSeats, opts.maxSeats || minSeats);
    var rowFilter = opts.rows || null; // Set of row names or null
    var blocks = [];
    var rows = (plan && plan.rows) || [];

    rows.forEach(function (row) {
      var rowName = String(row.physicalName != null ? row.physicalName : row.rowName);
      if (rowFilter && !rowFilter.has(rowName.toUpperCase())) return;
      var seats = (row.seats || []).slice().sort(function (a, b) {
        return a.columnIndex - b.columnIndex;
      });
      var run = [];
      var flush = function () {
        if (run.length >= minSeats) {
          blocks.push({
            row: rowName,
            seats: run.map(function (s) { return String(s.id); }),
            size: run.length,
            fits: Math.min(run.length, maxSeats),
            loveSeats: run.some(isLoveSeat)
          });
        }
        run = [];
      };
      seats.forEach(function (seat) {
        var free = seat.status === FREE;
        var prev = run[run.length - 1];
        if (free && prev && seat.columnIndex === prev.columnIndex + 1) {
          run.push(seat);
        } else {
          flush();
          if (free) run.push(seat);
        }
      });
      flush();
    });
    return blocks;
  }

  /** Count free / sold seats in a plan (wheelchair spaces left out). */
  function countSeats(plan) {
    var free = 0, total = 0;
    ((plan && plan.rows) || []).forEach(function (row) {
      (row.seats || []).forEach(function (s) {
        if (s.status === WHEELCHAIR) return;
        total++;
        if (s.status === FREE) free++;
      });
    });
    return { free: free, total: total };
  }

  /** Row names in display order (as the plan lists them). */
  function rowNames(plan) {
    return ((plan && plan.rows) || []).map(function (r) {
      return String(r.physicalName != null ? r.physicalName : r.rowName);
    });
  }

  /** "2026-12-17T17:00:00+01:00" -> {date:"2026-12-17", time:"17:00"} using the cinema's own clock. */
  function splitShowtime(iso) {
    var m = String(iso || '').match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
    return m ? { date: m[1], time: m[2] } : { date: '', time: '' };
  }

  var api = {
    parseRows: parseRows,
    findBlocks: findBlocks,
    countSeats: countSeats,
    rowNames: rowNames,
    splitShowtime: splitShowtime
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CQC = api;
})(this);
