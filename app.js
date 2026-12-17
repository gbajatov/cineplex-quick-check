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
    return ((s.technologies && s.technologies[0]) || []).join(', ');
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
    $('film').addEventListener('change', renderDates);
    $('form').addEventListener('submit', function (e) { e.preventDefault(); search(); });
    var pre = new URLSearchParams(location.search).get('film');
    if (pre && sessionsByFilm[pre]) $('film').value = pre;
    renderDates();
    setStatus('');
    $('form').hidden = false;
  }

  function renderDates() {
    var sessions = sessionsByFilm[$('film').value] || [];
    var dates = [];
    sessions.forEach(function (s) {
      var d = CQC.splitShowtime(s.showtime).date;
      if (dates.indexOf(d) < 0) dates.push(d);
    });
    dates.sort();
    $('dates').innerHTML = dates.map(function (d, i) {
      var n = sessions.filter(function (s) { return CQC.splitShowtime(s.showtime).date === d; }).length;
      return '<label title="' + n + ' showings"><input type="checkbox" name="date" value="' + d + '"' +
        (i < 3 ? ' checked' : '') + '>' + esc(dayLabel(d)) + '</label>';
    }).join('');
    $('dates-hint').textContent = dates.length + ' days with showings. The first three are ticked.';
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
    var filmId = $('film').value;
    var dates = checked('date');
    var minSeats = Math.max(1, parseInt($('min').value, 10) || 1);
    var maxSeats = Math.max(minSeats, parseInt($('max').value, 10) || minSeats);
    var rowList = checked('row');
    var rows = rowList.length ? new Set(rowList) : null;
    if (!dates.length) { setStatus('Tick at least one date.', true); return; }

    var sessions = (sessionsByFilm[filmId] || []).filter(function (s) {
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
        var blocks = CQC.findBlocks(plan, { minSeats: minSeats, maxSeats: maxSeats, rows: rows });
        var counts = CQC.countSeats(plan);
        if (blocks.length) found++;
        cards[s.id].className = 'show' + (blocks.length ? '' : ' none');
        cards[s.id].innerHTML = header(s, true) + body(blocks, counts, minSeats, maxSeats, rows);
      }, function (err) {
        cards[s.id].innerHTML = header(s, true) + '<p class="meta">Could not read the seat map (' + esc(err.message) + ').</p>';
      });
    }).then(function () {
      $('go').disabled = false;
      setStatus(found + ' of ' + sessions.length + ' showings have ' + minSeats + '+ free seats together' +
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
    var meta = '<p class="meta">' + counts.free + ' of ' + counts.total + ' seats free.</p>';
    if (!blocks.length) {
      return meta + '<p>No ' + minSeats + ' seats side by side' + (rows ? ' in your rows' : '') + '.</p>';
    }
    var byRow = {};
    blocks.forEach(function (b) { (byRow[b.row] = byRow[b.row] || []).push(b); });
    var items = Object.keys(byRow).map(function (row) {
      var parts = byRow[row].map(function (b) {
        var seats = b.seats.length > 1 ? 'seats ' + b.seats[0] + '–' + b.seats[b.seats.length - 1] : 'seat ' + b.seats[0];
        var txt = seats + ' (' + b.size + ' free' + (b.size > maxSeats ? ', room for ' + maxSeats : '') + ')';
        return txt + (b.loveSeats ? ' <span class="tag">love seats</span>' : '');
      });
      return '<li><strong>Row ' + esc(row) + ':</strong> ' + parts.join('; ') + '</li>';
    });
    return meta + '<ul>' + items.join('') + '</ul>';
  }

  load();
})();
