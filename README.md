# cineplex-quick-check

Find showings at Cineplexx Skopje where your group can sit together.

Pick a film that is showing now, tick the dates to check, set the smallest and largest group size, and tick the rows you like. The page reads the seat map of every matching showing and lists the blocks of free seats side by side, row by row, with a **Book on Cineplexx** link for each showing.

## What it reads, and what it never does

- It only sends GET requests to Cineplexx's public API at `https://app.cineplexx.mk/api/v1`. No sign-in, no cookies.
- Reading a seat map does not create an order or hold any seats.
- It never picks, holds or buys seats. **Book on Cineplexx** opens Cineplexx's own booking page. Booking there is a normal Cineplexx order, and Cineplexx may hold the seats you pick there for a few minutes.
- Seat maps change as people book, so a block shown here can be gone a minute later.
- This project is not affiliated with Cineplexx.

Endpoints used:

| What | Endpoint |
| --- | --- |
| Showings for all upcoming days | `GET /cinemas/1141/sessions` |
| Films showing now (titles) | `GET /movies?date=YYYY-MM-DD&location=all&category=now` |
| One film's title, if missing above | `GET /movies/{movieId}?date=YYYY-MM-DD&location=all` |
| Seat map of one showing | `GET /seat-plan/1141/{sessionId}` |

In a seat map, status `0` is free, `1` is sold and `3` is a wheelchair space. A gap in `columnIndex` is an aisle, so seats on either side of it are not counted as together. Seat numbers run right to left, as in the cinema.

## Running it

### As a web page

Open `index.html` from any static host (for example GitHub Pages). The page first calls the Cineplexx API directly from the browser. That only works if Cineplexx allows calls from other sites (CORS). If it doesn't, the page says so and points you to the local option below.

### On your own computer (always works)

```sh
python3 serve.py          # or: python3 serve.py 8080
```

Then open http://localhost:8000/?api=local. `serve.py` uses only Python's standard library. It serves the page and forwards a short, fixed list of read-only API paths to Cineplexx. Any other path, such as an order, is refused.

### Handy links

- `?film=HO00019586` preselects a film by its Cineplexx id.
- `?api=local` skips the direct call and uses `serve.py`.

## Tests

```sh
npm test         # seat logic (Node) and the serve.py allow-list (Python)
npm install && npm run e2e   # the whole page in jsdom against a mocked API
```

`tests/maps-2026-12-17.txt` holds real seat maps read from the Cineplexx API on 17 December 2026, used as test data.

## Files

- `index.html`, `style.css`: the page
- `app.js`: loads films and showings, runs the search, draws the results
- `seats.js`: the seat logic (`findBlocks`, `countSeats`, `parseRows`, `splitShowtime`), shared by the page and the tests
- `serve.py`: local server and read-only API forwarder
