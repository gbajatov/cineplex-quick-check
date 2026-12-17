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

  // Cineplexx marks each seat with an icon id (the plan's "icons" list names them).
  // These ids are VIP or premium seats: cinegold, deluxe, luxury, supreme, VIP and the boxes.
  var VIP_ICONS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 38, 40, 42, 43, 44, 45, 46, 47, 48];

  function isLoveSeat(seat) {
    return !!(seat.doubleSeatId || (seat.seatsInGroup && seat.seatsInGroup.length > 1));
  }

  // Area codes (e.g. "0000000002") whose seats carry a VIP icon somewhere in the plan.
  // A sold seat shows the "occupied" icon, so the area code is what tells its type.
  function vipAreas(plan) {
    var codes = {};
    ((plan && plan.rows) || []).forEach(function (row) {
      (row.seats || []).forEach(function (s) {
        if (VIP_ICONS.indexOf(s.seatIconId) >= 0 || VIP_ICONS.indexOf(s.seatImprovedIconId) >= 0) {
          codes[s.areaCategoryCode] = true;
        }
      });
    });
    return codes;
  }

  function isVip(seat, areas) {
    return VIP_ICONS.indexOf(seat.seatIconId) >= 0 || !!(areas && seat.areaCategoryCode && areas[seat.areaCategoryCode]);
  }

  /** Seat type: "love" (sold as a pair), "vip" (VIP or premium area) or "single". A VIP love seat is "love" with vip=true. */
  function seatType(seat, areas) {
    if (isLoveSeat(seat)) return 'love';
    if (isVip(seat, areas)) return 'vip';
    return 'single';
  }

  function typeAllowed(seat, areas, types) {
    if (!types) return true;
    var love = isLoveSeat(seat), vip = isVip(seat, areas);
    return (love && types.has('love')) || (vip && types.has('vip')) || (!love && !vip && types.has('single'));
  }

  /**
   * Find blocks of side-by-side free seats in one seat plan.
   * Seats are side by side when they are in the same row and their columnIndex
   * values follow each other with no gap (a gap is an aisle or a missing seat).
   * opts.types is a Set of "single", "love", "vip" (null = any type); seats of
   * other types count as not available.
   * Returns [{row, seats:[seat numbers left to right], detail:[{id,type,vip}], size, fits, loveSeats}]
   * where size >= minSeats and fits = min(size, maxSeats).
   */
  function findBlocks(plan, opts) {
    opts = opts || {};
    var minSeats = Math.max(1, opts.minSeats || 1);
    var maxSeats = Math.max(minSeats, opts.maxSeats || minSeats);
    var rowFilter = opts.rows || null; // Set of row names or null
    var types = opts.types && opts.types.size ? opts.types : null;
    var areas = vipAreas(plan);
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
            detail: run.map(function (s) {
              var g = s.seatsInGroup || [];
              var half = isLoveSeat(s) && g.length > 1 ? (s.columnIndex === Math.min.apply(null, g) ? 'left' : 'right') : '';
              return { id: String(s.id), type: seatType(s, areas), vip: isVip(s, areas), half: half };
            }),
            size: run.length,
            fits: Math.min(run.length, maxSeats),
            loveSeats: run.some(isLoveSeat)
          });
        }
        run = [];
      };
      seats.forEach(function (seat) {
        var free = seat.status === FREE && typeAllowed(seat, areas, types);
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

  /** Count free / all seats in a plan (wheelchair spaces left out), overall and by seat type. */
  function countSeats(plan) {
    var free = 0, total = 0, areas = vipAreas(plan);
    var byType = { single: { free: 0, total: 0 }, love: { free: 0, total: 0 }, vip: { free: 0, total: 0 } };
    ((plan && plan.rows) || []).forEach(function (row) {
      (row.seats || []).forEach(function (s) {
        if (s.status === WHEELCHAIR) return;
        var t = byType[seatType(s, areas)];
        total++; t.total++;
        if (s.status === FREE) { free++; t.free++; }
      });
    });
    return { free: free, total: total, byType: byType };
  }

  /** Projection tags of a session, e.g. ["3D", "INFINITY VISION"]. */
  function projectionTags(session) {
    return ((session && session.technologies && session.technologies[0]) || []).map(function (t) { return String(t).trim(); }).filter(Boolean);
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
    seatType: seatType,
    vipAreas: vipAreas,
    projectionTags: projectionTags,
    rowNames: rowNames,
    splitShowtime: splitShowtime
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CQC = api;
})(this);
