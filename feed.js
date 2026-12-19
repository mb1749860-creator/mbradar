/* M.B Radar - data layer
   Free ADS-B feeds, no API keys. Every provider is called through a relay chain
   because none of them send CORS headers, so a plain browser page cannot read
   them directly. Order: direct fetch first, then the text relay (r.jina.ai). */
(function (global) {
  'use strict';

  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem('mbradar.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('mbradar.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  var PROVIDERS = [
    {
      id: 'adsblol', name: 'adsb.lol',
      url: function (lat, lon, r) { return 'https://api.adsb.lol/v2/point/' + lat.toFixed(3) + '/' + lon.toFixed(3) + '/' + r; },
      dailyLimit: 500, note: '500/day per IP, ODbL 1.0'
    },
    {
      id: 'adsbfi', name: 'adsb.fi',
      url: function (lat, lon, r) { return 'https://opendata.adsb.fi/api/v2/lat/' + lat.toFixed(3) + '/lon/' + lon.toFixed(3) + '/dist/' + r; },
      dailyLimit: 0, note: '1 req/sec, personal non-commercial'
    }
  ];

  function today() { var d = new Date(); return d.getUTCFullYear() + '-' + (d.getUTCMonth() + 1) + '-' + d.getUTCDate(); }

  function budget() {
    var b = LS.get('budget', null);
    if (!b || b.day !== today()) { b = { day: today(), used: {} }; LS.set('budget', b); }
    if (!b.used) b.used = {};
    return b;
  }
  function usedOf(id) { return budget().used[id] || 0; }
  function bump(id) { var b = budget(); b.used[id] = (b.used[id] || 0) + 1; LS.set('budget', b); }

  // Provider order for the day: adsb.lol until it nears its 500/day cap,
  // then adsb.fi carries the rest of the day.
  function providerOrder() {
    var lol = usedOf('adsblol');
    return lol < 430 ? [PROVIDERS[0], PROVIDERS[1]] : [PROVIDERS[1], PROVIDERS[0]];
  }

  function timeout(ms) {
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) return AbortSignal.timeout(ms);
    var c = new AbortController(); setTimeout(function () { c.abort(); }, ms); return c.signal;
  }

  function parseRelay(text) {
    var i = text.indexOf('{');
    if (i < 0) throw new Error('relay: no json');
    var body = text.slice(i);
    var j = body.lastIndexOf('}');
    if (j > 0) body = body.slice(0, j + 1);
    return JSON.parse(body);
  }

  function fetchJson(url, ms) {
    var direct = fetch(url, { cache: 'no-store', signal: timeout(ms || 6000) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    return direct.catch(function () {
      // Relay: the providers block cross-origin reads, so fall back to a text relay.
      return fetch('https://r.jina.ai/' + url, { signal: timeout(16000) })
        .then(function (r) { if (!r.ok) throw new Error('relay HTTP ' + r.status); return r.text(); })
        .then(parseRelay);
    });
  }

  function normalize(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (typeof a.lat !== 'number' || typeof a.lon !== 'number') continue;
      var alt = typeof a.alt_baro === 'number' ? a.alt_baro : (typeof a.alt_geom === 'number' ? a.alt_geom : null);
      out.push({
        hex: a.hex,
        cs: (a.flight || '').trim(),
        reg: a.r || '',
        type: a.t || '',
        alt: alt,
        gs: typeof a.gs === 'number' ? a.gs : null,
        trk: typeof a.track === 'number' ? a.track : (typeof a.true_heading === 'number' ? a.true_heading : null),
        vs: typeof a.baro_rate === 'number' ? a.baro_rate : (typeof a.geom_rate === 'number' ? a.geom_rate : null),
        squawk: a.squawk || '',
        lat: a.lat, lon: a.lon,
        seen: typeof a.seen_pos === 'number' ? a.seen_pos : 0,
        ts: Date.now()
      });
    }
    return out;
  }

  var lastGood = null;

  function fetchTraffic(lat, lon, radius) {
    var order = providerOrder();
    var i = 0;
    function attempt() {
      if (i >= order.length) {
        if (lastGood) return Promise.resolve({ ok: true, stale: true, aircraft: lastGood.aircraft, provider: lastGood.provider, ts: lastGood.ts });
        return Promise.reject(new Error('all feeds failed'));
      }
      var p = order[i++];
      if (p.dailyLimit && usedOf(p.id) >= p.dailyLimit) return attempt();
      return fetchJson(p.url(lat, lon, radius)).then(function (json) {
        bump(p.id);
        var list = json.ac || json.aircraft || [];
        var aircraft = normalize(list);
        lastGood = { aircraft: aircraft, provider: p.name, ts: Date.now() };
        return { ok: true, stale: false, aircraft: aircraft, provider: p.name, ts: lastGood.ts, count: aircraft.length };
      }).catch(function () { return attempt(); });
    }
    return attempt();
  }

  // ---- route + airport metadata (adsbdb: CORS enabled, free, 512 req/min) ----
  var routeCache = LS.get('routes', {});
  var airportCache = LS.get('airports', {});

  function saveCaches() { LS.set('routes', routeCache); LS.set('airports', airportCache); }

  function lookupRoute(callsign) {
    if (!callsign) return Promise.resolve(null);
    var key = callsign.toUpperCase();
    if (routeCache[key] !== undefined) return Promise.resolve(routeCache[key]);
    return fetch('https://api.adsbdb.com/v0/callsign/' + encodeURIComponent(key), { signal: timeout(8000) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var fr = j && j.response && j.response.flightroute;
        var res = null;
        if (fr) {
          res = {
            airline: fr.airline ? fr.airline.name : '',
            origin: fr.origin ? { icao: fr.origin.icao_code, iata: fr.origin.iata_code, name: fr.origin.municipality || fr.origin.name, country: fr.origin.country_name } : null,
            dest: fr.destination ? { icao: fr.destination.icao_code, iata: fr.destination.iata_code, name: fr.destination.municipality || fr.destination.name, country: fr.destination.country_name } : null
          };
        }
        routeCache[key] = res; saveCaches();
        return res;
      })
      .catch(function () { return null; });
  }

  function lookupAirport(icao) {
    if (!/^[A-Za-z]{4}$/.test(icao)) return Promise.resolve(null);
    var key = icao.toUpperCase();
    if (airportCache[key]) return Promise.resolve(airportCache[key]);
    return fetch('https://api.adsbdb.com/v0/airport/' + key, { signal: timeout(8000) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var a = j && j.response && j.response.airport;
        if (!a) return null;
        var res = { icao: a.icao_code, iata: a.iata_code, name: a.name, lat: a.latitude, lon: a.longitude, country: a.country_name };
        airportCache[key] = res; saveCaches();
        return res;
      })
      .catch(function () { return null; });
  }

  global.Feed = {
    fetchTraffic: fetchTraffic,
    lookupRoute: lookupRoute,
    lookupAirport: lookupAirport,
    budget: budget,
    usedOf: usedOf,
    providers: PROVIDERS,
    lastGood: function () { return lastGood; }
  };
})(window);
