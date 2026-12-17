// Run with: npm install && npm run e2e
// DOM end-to-end check of cineplex-quick-check in jsdom, with a mocked Cineplexx API.
const fs = require('fs');
const { JSDOM } = require('jsdom');
const path = require('path');
const REPO = path.join(__dirname, '..', '..');
const fx = require(REPO + '/tests/fixtures.js');

const raw = fs.readFileSync(path.join(REPO, 'tests', 'maps-2026-12-17.txt'), 'utf8');
const maps = {};
raw.split(/\n\s*\n/).forEach(block => {
  const lines = block.trim().split('\n');
  const m = lines[0].match(/id 1141-(\d+)/);
  if (m) maps[m[1]] = fx.fromTextMap(lines.slice(1).filter(l => /^R\w+:/.test(l)));
});
const s = (sid, movieId, showtime, screen) => ({ id: '1141-' + sid, cinemaId: '1141', movieId, sessionId: sid,
  screenName: screen, technologies: [['2D'], []], showtime, status: 'yellow' });
const sessions = [
  { date: '2030-01-05T00:00:00+01:00', sessions: [
    s('88299', 'HOA', '2030-01-05T17:00:00+01:00', 'Сала 6'),
    s('88303', 'HOA', '2030-01-05T18:00:00+01:00', 'САЛА 9'),
    s('99999', 'HOB', '2030-01-05T19:00:00+01:00', 'Сала 1') ] },
  { date: '2030-01-06T00:00:00+01:00', sessions: [ s('88293', 'HOA', '2030-01-06T20:00:00+01:00', 'Сала 5') ] },
  { date: '2030-01-09T00:00:00+01:00', sessions: [ s('86785', 'HOA', '2030-01-09T20:00:00+01:00', 'Сала 2') ] },
  { date: '2020-01-01T00:00:00+01:00', sessions: [ s('86902', 'HOA', '2020-01-01T20:00:00+01:00', 'Old') ] },
];
const movies = [{ id: 'HOA', master: { titleCalculated: 'Дум', titleOriginalCalculated: 'Doom' } }];
function apiResponse(p) {
  if (/^\/cinemas\/1141\/sessions/.test(p)) return sessions;
  if (/^\/movies\?/.test(p)) return movies;
  if (/^\/movies\/HOB/.test(p)) return { titleCalculated: 'Друг филм', titleOriginalCalculated: 'Other film' };
  const m = p.match(/^\/seat-plan\/1141\/(\d+)$/);
  if (m && maps[m[1]]) return maps[m[1]];
  return null;
}

let failures = 0;
const check = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 5000) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(20); } return false; }

async function run(mode, query) {
  const html = fs.readFileSync(REPO + '/index.html', 'utf8').replace(/<script[^>]*src=[^>]*><\/script>/g, '');
  const dom = new JSDOM(html, { url: 'https://gbajatov.github.io/cineplex-quick-check/' + query, runScripts: 'outside-only' });
  const w = dom.window, calls = [];
  w.console.error = () => {};
  w.fetch = (url, opts) => {
    calls.push((opts && opts.method || 'GET') + ' ' + url);
    const direct = url.startsWith('https://app.cineplexx.mk/api/v1');
    const local = url.startsWith('api/v1');
    if (direct && mode === 'blocked') return Promise.reject(new TypeError('Failed to fetch')); // CORS refusal
    const p = url.replace('https://app.cineplexx.mk/api/v1', '').replace(/^api\/v1/, '');
    const data = (direct || local) ? apiResponse(p) : null;
    return Promise.resolve({ ok: !!data, status: data ? 200 : 404, json: () => Promise.resolve(data) });
  };
  w.eval(fs.readFileSync(REPO + '/seats.js', 'utf8'));
  w.eval(fs.readFileSync(REPO + '/app.js', 'utf8'));
  const d = w.document, $ = id => d.getElementById(id);
  check(await waitFor(() => !$('form').hidden), `[${mode}] form shows after loading`);
  const opts = [...$('film').options].map(o => o.textContent);
  check(opts.length === 2 && opts.some(o => /Дум \(Doom\) · 4 showings/.test(o)) && opts.some(o => /Other film/.test(o)), `[${mode}] films: ${opts.join(' | ')}`);
  $('film').value = 'HOA';
  $('film').dispatchEvent(new w.Event('change'));
  const dates = [...d.querySelectorAll('#dates input')].map(i => i.value + (i.checked ? '*' : ''));
  check(dates.join() === '2030-01-05*,2030-01-06*,2030-01-09*', `[${mode}] past showing dropped, dates ${dates}`);
  d.querySelector('#dates input[value="2030-01-09"]').checked = false;
  $('min').value = '3'; $('max').value = '4';
  ['8', '9', '10', '11', '12', '13'].forEach(r => { d.querySelector(`#rows input[value="${r}"]`).checked = true; });
  $('form').dispatchEvent(new w.Event('submit', { cancelable: true }));
  check(await waitFor(() => /showings have/.test($('status').textContent)), `[${mode}] search finishes`);
  console.log('  status: ' + $('status').textContent);
  const cards = [...d.querySelectorAll('.show')].map(c => c.textContent.replace(/\s+/g, ' ').trim());
  cards.forEach(c => console.log('  card: ' + c));
  check(cards.length === 3, `[${mode}] three showings checked (Jan 9 unticked)`);
  check(cards.every(c => !/Row [1-7]:/.test(c)), `[${mode}] only rows 8-13 listed`);
  check(/Row 13: seats 21–14 \(8 free, room for 4\)/.test(cards[0]), `[${mode}] row 13 block of 8 in 1141-88299`);
  const links = [...d.querySelectorAll('.show a')].map(a => a.href);
  check(links.length === 3 && links.every(h => h.startsWith('https://www.cineplexx.mk/purchase/wizard/1141-')), `[${mode}] Book links`);
  check(calls.every(c => c.startsWith('GET ')) && !calls.some(c => /order/i.test(c)), `[${mode}] only GET calls, no orders (${calls.length})`);
  if (mode === 'blocked') check(calls.some(c => c.startsWith('GET api/v1/seat-plan')), `[${mode}] fell back to local proxy`);
  w.close();
}

(async () => {
  await run('direct', '');
  await run('blocked', '');
  console.log(failures ? failures + ' FAILURES' : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})();
