# M.B Radar

Live flight radar over Egypt, made by Mohamed Belal. Static site on GitHub Pages.

## Data

- Live traffic: [adsb.lol](https://www.adsb.lol/docs/open-data/api) (no key, 500 requests/day per IP, ODbL 1.0)
  with [adsb.fi](https://github.com/adsbfi/opendata) as fallback (1 request/second, personal non-commercial).
- Neither feed sends CORS headers, so the page cannot read them directly. The app tries the feed,
  then text relays (`r.jina.ai`, `allorigins`, `codetabs`), then `data/snapshot.json`, then the
  positions this device stored last time. The Layers panel always shows which one answered.
- Routes and airport data: [adsbdb](https://api.adsbdb.com/) (CORS enabled). Any airport outside the
  built-in table is looked up through Nominatim.
- Chart: Egypt AIP ENR 6-1 (2025), georeferenced overlay in `data/chart-overlay.webp`; reporting
  points extracted from the same sheet into `data/points.json`, airway labels into `data/airways.json`.

## Fallback snapshot

`data/snapshot.json` is written by `scripts/refresh_snapshot.py` (four 250 nm regions covering Egypt).
It is served from the site's own origin, so it needs no relay. If GitHub ever gets a token with the
`workflow` scope, `scripts/snapshot-workflow.yml` can be moved to `.github/workflows/snapshot.yml`
to run it on a schedule instead of by hand.

## Budget

Polls one region per tick, 20 s while the tab is visible (15/20/30/60 s selectable), pauses when the
tab is hidden, and stops calling adsb.lol after ~430 requests in a day, leaving adsb.fi to carry the rest.
