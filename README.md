# cineplex-quick-check

Find showings at Cineplexx Skopje where your group can sit together.

Live at https://gbajatov.github.io/cineplex-quick-check/

Pick a film that is showing now, then choose:

- **Projection:** 2D, 3D, INFINITY VISION or whatever Cineplexx lists for that film. Showings with any ticked type are checked, and the date list follows your choice.
- **Dates** to check.
- **Seats together:** the smallest and largest group size.
- **Seat types:** single, love seats, VIP.
- **Preferred rows.**

The page reads the seat map of every matching showing and lists the blocks of free seats side by side, row by row. Each block is drawn as seat icons with the seat number inside (grey for single, pink for love seats, gold with a crown for VIP), followed by the same information as text. Each showing has a **Book on Cineplexx** link.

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

Seat types come from the same seat map:

- **Love seat:** the seat has a `doubleSeatId` (its pair, such as `8-9`). Love seats are sold in pairs.
- **VIP:** the seat's `seatIconId` is one of Cineplexx's VIP or premium icons (VIP, cinegold, deluxe, luxury, supreme, boxes; the plan's own `icons` list names them), or the seat is in an area (`areaCategoryCode`) whose seats carry such an icon. In Screen 6, rows 8 to 13 are VIP.
- **Single:** every other seat.

Projection types are the first list in each showing's `technologies`, for example `["3D", "INFINITY VISION"]`.

Calling the API straight from the page works: Cineplexx allows it (checked on the live site on 17 December 2026).

## Running it

### As a web page

Open `index.html` from any static host (for example GitHub Pages). The page calls the Cineplexx API directly from the browser. If that ever stops working (Cineplexx can block calls from other sites), the page says so and points you to the local option below.

### On your own computer (always works)

```sh
python3 serve.py          # or: python3 serve.py 8080
```

Then open http://localhost:8000/?api=local. `serve.py` uses only Python's standard library. It serves the page and forwards a short, fixed list of read-only API paths to Cineplexx. Any other path, such as an order, is refused.

### After an update

`index.html` loads `style.css`, `seats.js` and `app.js` with a `?v=` number so that browsers fetch the new files. Raise that number in `index.html` whenever you change one of them.

### Handy links

- `?film=HO00019586` preselects a film by its Cineplexx id.
- `?api=local` skips the direct call and uses `serve.py`.

## Tests

```sh
npm test         # seat logic (Node) and the serve.py allow-list (Python)
npm install && npm run e2e   # the whole page in jsdom against a mocked API
```

`tests/maps-2026-12-17.txt` holds real seat maps read from the Cineplexx API on 17 December 2026, used as test data.

## Icons

The seat icons are simple SVG shapes drawn in `app.js` for this project. No outside images or icon sets are used, so there is nothing to credit or license.

## Files

- `index.html`, `style.css`: the page
- `app.js`: loads films and showings, runs the search, draws the results
- `seats.js`: the seat logic (`findBlocks`, `countSeats`, `parseRows`, `splitShowtime`), shared by the page and the tests
- `serve.py`: local server and read-only API forwarder
