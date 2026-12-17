/* cineplex-quick-check: browser app. Reads Cineplexx Skopje's public API with GET requests only. */
(function () {
  'use strict';

  var CINEMA_ID = '1141'; // Cineplexx Skopje, the only cinema the .mk API lists
  var DIRECT_API = 'https://app.cineplexx.mk/api/v1';
  var LOCAL_API = 'api/v1'; // served by serve.py when Cineplexx doesn't allow direct calls
  var BOOK_URL = 'https://www.cineplexx.mk/purchase/wizard/';
  var MAX_ROWS = 20;
  var PARALLEL = 3;

  var $ = function (id) { return document.getElementById(id); };
  var apiBase = null;
  var sessionsByFilm = {}; // movieId -> [session]
  var titles = {};         // movieId -> {title, original}

  function setStatus(text, isError) {
    var el = $('status');
    el.textContent = text;
    el.className = 'status' + (isError ? ' error' : '');
    el.hidden = !text;
  }

  function getJson(base, path) {
    return fetch(base + path, { method: 'GET', credentials: 'omit', cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + path);
        return r.json();
      });
  }

  // Pick the API base once: direct first, then the local proxy.
  function api(path) {
    if (apiBase) return getJson(apiBase, path);
    var forced = new URLSearchParams(location.search).get('api');
    var order = forced === 'local' ? [LOCAL_API] : [DIRECT_API, LOCAL_API];
    var attempt = function (i, lastErr) {
      if (i >= order.length) return Promise.reject(lastErr);
      return getJson(order[i], path).then(function (data) {
        apiBase = order[i];
        return data;
      }, function (err) { return attempt(i + 1, err); });
    };
    return attempt(0, null);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function dayLabel(date) {
    var d = new Date(date + 'T12:00:00');
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  }

  function techLabel(s) {
    return CQC.projectionTags(s).join(', ');
  }

  // Seat icons, drawn here as plain SVG (no outside images).
  var SEAT_COLORS = {
    single: ['#57606a', '#3d444d'],
    love: ['#cf2f7c', '#9e1f5c'],
    vip: ['#bf8700', '#8a6100']
  };
  function seatSvg(type, label, half) {
    var c = SEAT_COLORS[type] || SEAT_COLORS.single;
    var back = half === 'left' ? '<path d="M9 2h23v18H9a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5z" fill="' + c[0] + '"/>'
      : half === 'right' ? '<path d="M0 2h23a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H0z" fill="' + c[0] + '"/>'
      : '<rect x="4" y="2" width="24" height="18" rx="5" fill="' + c[0] + '"/>';
    var cushion = half === 'left' ? '<path d="M7 18h25v9H7a3 3 0 0 1-3-3v-3a3 3 0 0 1 3-3z" fill="' + c[1] + '"/>'
      : half === 'right' ? '<path d="M0 18h25a3 3 0 0 1 3 3v3a3 3 0 0 1-3 3H0z" fill="' + c[1] + '"/>'
      : '<rect x="4" y="18" width="24" height="9" rx="3" fill="' + c[1] + '"/>';
    var arms = (half === 'right' ? '' : '<rect x="0" y="10" width="5" height="17" rx="2" fill="' + c[1] + '"/>') +
      (half === 'left' ? '' : '<rect x="27" y="10" width="5" height="17" rx="2" fill="' + c[1] + '"/>');
    var crown = type === 'vip' ? '<path d="M11 6l2.5 2 2.5-3 2.5 3 2.5-2-1 4h-8z" fill="#fff" opacity=".85"/>' : '';
    var text = label ? '<text x="16" y="' + (crown ? 18 : 15) + '" text-anchor="middle" font-size="' + (String(label).length > 2 ? 8 : 10) +
      '" font-weight="700" font-family="sans-serif" fill="#fff">' + esc(label) + '</text>' : '';
    return '<svg viewBox="0 0 32 28" aria-hidden="true">' + back + cushion + arms + crown + text + '</svg>';
  }

  function seatRow(detail) {
    return '<span class="seats">' + detail.map(function (d) {
      var name = d.type === 'love' ? 'love seat' : d.type === 'vip' ? 'VIP seat' : 'seat';
      return '<span class="seat ' + d.half + '" title="' + name + ' ' + esc(d.id) + '">' + seatSvg(d.type === 'love' && d.vip ? 'love' : d.type, d.id, d.half) + '</span>';
    }).join('') + '</span>';
  }

  function load() {
    var today = new Date().toISOString().slice(0, 10);
    Promise.all([
      api('/cinemas/' + CINEMA_ID + '/sessions'),
      api('/movies?date=' + today + '&location=all&category=now').catch(function () { return []; })
    ]).then(function (res) {
      var days = res[0] || [], movies = res[1] || [];
      movies.forEach(function (m) {
        var master = m.master || m;
        titles[m.id] = { title: master.titleCalculated || master.title, original: master.titleOriginalCalculated };
      });
      var now = Date.now();
      days.forEach(function (day) {
        (day.sessions || []).forEach(function (s) {
          if (new Date(s.showtime).getTime() < now) return; // already started
          (sessionsByFilm[s.movieId] = sessionsByFilm[s.movieId] || []).push(s);
        });
      });
      var missing = Object.keys(sessionsByFilm).filter(function (id) { return !titles[id]; });
      return Promise.all(missing.map(function (id) {
        return api('/movies/' + encodeURIComponent(id) + '?date=' + today + '&location=all').then(function (m) {
          titles[id] = { title: m.titleCalculated || m.title, original: m.titleOriginalCalculated };
        }, function () { titles[id] = { title: id }; });
      }));
    }).then(buildForm, function (err) {
      console.error(err);
      setStatus('Could not reach the Cineplexx API from this page. Cineplexx may not allow other sites to call it. ' +
        'Run the page locally with "python3 serve.py" (see the README) and open http://localhost:8000 instead.', true);
    });
  }

  function buildForm() {
    var ids = Object.keys(sessionsByFilm).sort(function (a, b) {
      return String(titles[a].title).localeCompare(String(titles[b].title));
    });
    if (!ids.length) { setStatus('Cineplexx lists no upcoming showings right now.', true); return; }
    $('film').innerHTML = ids.map(function (id) {
      var t = titles[id];
      var label = t.title + (t.original && t.original !== t.title ? ' (' + t.original + ')' : '');
      return '<option value="' + esc(id) + '">' + esc(label) + ' · ' + sessionsByFilm[id].length + (sessionsByFilm[id].length === 1 ? ' showing' : ' showings') + '</option>';
    }).join('');
    $('rows').innerHTML = Array.from({ length: MAX_ROWS }, function (_, i) {
      return '<label><input type="checkbox" name="row" value="' + (i + 1) + '">' + (i + 1) + '</label>';
    }).join('');
    $('film').addEventListener('change', function () { $('dates').innerHTML = ''; renderProjection(); renderDates(); });
    $('projection').addEventListener('change', renderDates);
    Array.prototype.forEach.call(document.querySelectorAll('.seat-icon'), function (el) {
      el.innerHTML = seatSvg(el.getAttribute('data-type'), '', '');
    });
    $('form').addEventListener('submit', function (e) { e.preventDefault(); search(); });
    var pre = new URLSearchParams(location.search).get('film');
    if (pre && sessionsByFilm[pre]) $('film').value = pre;
    renderProjection();
    renderDates();
    setStatus('');
    $('form').hidden = false;
  }

  function renderProjection() {
    var tags = [];
    (sessionsByFilm[$('film').value] || []).forEach(function (s) {
      CQC.projectionTags(s).forEach(function (t) { if (tags.indexOf(t) < 0) tags.push(t); });
    });
    tags.sort();
    $('projection').innerHTML = tags.length ? tags.map(function (t) {
      return '<label><input type="checkbox" name="proj" value="' + esc(t) + '" checked>' + esc(t) + '</label>';
    }).join('') : '<span class="hint">Cineplexx lists no projection type for this film.</span>';
  }

  // Sessions of the chosen film whose projection matches a ticked type.
  function filmSessions() {
    var sessions = sessionsByFilm[$('film').value] || [];
    var boxes = document.querySelectorAll('input[name=proj]');
    if (!boxes.length) return sessions;
    var want = checked('proj');
    return sessions.filter(function (s) {
      var tags = CQC.projectionTags(s);
      return !tags.length || tags.some(function (t) { return want.indexOf(t) >= 0; });
    });
  }

  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

  function renderDates() {
    var before = checked('date');
    var sessions = filmSessions();
    var dates = [];
    sessions.forEach(function (s) {
      var d = CQC.splitShowtime(s.showtime).date;
      if (dates.indexOf(d) < 0) dates.push(d);
    });
    dates.sort();
    $('dates').innerHTML = dates.map(function (d, i) {
      var n = sessions.filter(function (s) { return CQC.splitShowtime(s.showtime).date === d; }).length;
      var on = before.length ? before.indexOf(d) >= 0 : i < 3;
      return '<label title="' + plural(n, 'showing') + '"><input type="checkbox" name="date" value="' + d + '"' +
        (on ? ' checked' : '') + '>' + esc(dayLabel(d)) + '</label>';
    }).join('');
    $('dates-hint').textContent = dates.length ? plural(dates.length, 'day') + ' with showings.' +
      (before.length ? '' : ' The first three are ticked.') : 'No showings of this film with the ticked projection types.';
  }

  function checked(name) {
    return Array.prototype.map.call(document.querySelectorAll('input[name=' + name + ']:checked'), function (i) { return i.value; });
  }

  // Run tasks with a small amount of parallelism to stay gentle on Cineplexx.
  function pool(items, worker) {
    var i = 0;
    var next = function () {
      if (i >= items.length) return Promise.resolve();
      var item = items[i++];
      return worker(item).then(next, next);
    };
    var runners = [];
    for (var k = 0; k < Math.min(PARALLEL, items.length); k++) runners.push(next());
    return Promise.all(runners);
  }

  function search() {
        var dates = checked('date');
    var minSeats = Math.max(1, parseInt($('min').value, 10) || 1);
    var maxSeats = Math.max(minSeats, parseInt($('max').value, 10) || minSeats);
    var rowList = checked('row');
    var rows = rowList.length ? new Set(rowList) : null;
    var typeList = checked('type');
    var types = typeList.length === 3 ? null : new Set(typeList);
    if (!typeList.length) { setStatus('Tick at least one seat type.', true); return; }
    if (!dates.length) { setStatus('Tick at least one date.', true); return; }

    var sessions = filmSessions().filter(function (s) {
      return dates.indexOf(CQC.splitShowtime(s.showtime).date) >= 0;
    }).sort(function (a, b) { return a.showtime < b.showtime ? -1 : 1; });

    var out = $('results');
    out.innerHTML = '';
    var cards = {};
    sessions.forEach(function (s) {
      var div = document.createElement('div');
      div.className = 'show';
      div.innerHTML = header(s) + '<p class="meta">Checking seats…</p>';
      out.appendChild(div);
      cards[s.id] = div;
    });
    $('go').disabled = true;
    var found = 0;
    setStatus('Checking ' + sessions.length + ' showings…');

    pool(sessions, function (s) {
      return api('/seat-plan/' + encodeURIComponent(s.cinemaId) + '/' + encodeURIComponent(s.sessionId)).then(function (plan) {
        var blocks = CQC.findBlocks(plan, { minSeats: minSeats, maxSeats: maxSeats, rows: rows, types: types });
        var counts = CQC.countSeats(plan);
        if (blocks.length) found++;
        cards[s.id].className = 'show' + (blocks.length ? '' : ' none');
        cards[s.id].innerHTML = header(s, true) + body(blocks, counts, minSeats, maxSeats, rows);
      }, function (err) {
        cards[s.id].innerHTML = header(s, true) + '<p class="meta">Could not read the seat map (' + esc(err.message) + ').</p>';
      });
    }).then(function () {
      $('go').disabled = false;
      var typeNames = { single: 'single', love: 'love', vip: 'VIP' };
      setStatus(found + ' of ' + plural(sessions.length, 'showing') + ' have ' + minSeats + '+ free ' +
        (types ? typeList.map(function (t) { return typeNames[t]; }).join(' or ') + ' ' : '') + 'seats together' +
        (rows ? ' in rows ' + rowList.join(', ') : '') + '.');
    });
  }

  function header(s, withLink) {
    var t = CQC.splitShowtime(s.showtime);
    return '<h3><span>' + esc(dayLabel(t.date)) + ' ' + esc(t.time) + ' · ' + esc(s.screenName) +
      ' <span class="tag">' + esc(techLabel(s)) + '</span></span>' +
      (withLink ? '<a href="' + BOOK_URL + encodeURIComponent(s.id) + '" target="_blank" rel="noopener">Book on Cineplexx</a>' : '') +
      '</h3>';
  }

  function body(blocks, counts, minSeats, maxSeats, rows) {
    var t = counts.byType || {};
    var kinds = [['single', 'single'], ['love', 'love seats'], ['vip', 'VIP']].filter(function (k) {
      return t[k[0]] && t[k[0]].total;
    }).map(function (k) { return t[k[0]].free + ' of ' + t[k[0]].total + ' ' + k[1]; });
    var meta = '<p class="meta">' + counts.free + ' of ' + counts.total + ' seats free' +
      (kinds.length > 1 ? ' (' + kinds.join(', ') + ')' : '') + '.</p>';
    if (!blocks.length) {
      return meta + '<p>No ' + minSeats + ' seats side by side' + (rows ? ' in your rows' : '') + ' of the ticked types.</p>';
    }
    var byRow = {};
    var order = [];
    blocks.forEach(function (b) {
      if (!byRow[b.row]) { byRow[b.row] = []; order.push(b.row); }
      byRow[b.row].push(b);
    });
    var items = order.map(function (row) {
      var parts = byRow[row].map(function (b) {
        var seats = b.seats.length > 1 ? 'seats ' + b.seats[0] + '–' + b.seats[b.seats.length - 1] : 'seat ' + b.seats[0];
        var txt = seats + ' (' + b.size + ' free' + (b.size > maxSeats ? ', room for ' + maxSeats : '') + ')';
        return '<div class="block">' + seatRow(b.detail) + '<span class="why">' + txt + '</span></div>';
      });
      return '<li><strong>Row ' + esc(row) + '</strong>' + parts.join('') + '</li>';
    });
    return meta + '<ul class="rows">' + items.join('') + '</ul>';
  }

  load();
})();
