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

  // Small built-in table so the common Egyptian fields resolve instantly and offline.
  var AIRPORTS = {
    HECA: { name: 'Cairo Intl', lat: 30.1219, lon: 31.4056 },
    HEAX: { name: 'Alexandria Intl', lat: 31.1839, lon: 29.9489 },
    HEGN: { name: 'Hurghada Intl', lat: 27.1783, lon: 33.7994 },
    HESH: { name: 'Sharm el-Sheikh Intl', lat: 27.9773, lon: 34.3947 },
    HESG: { name: 'Sohag Intl', lat: 26.3428, lon: 31.7428 },
    HEAR: { name: 'El Arish Intl', lat: 31.0733, lon: 33.8358 },
    HEBL: { name: 'Abu Simbel', lat: 22.3759, lon: 31.6117 },
    HEAW: { name: 'El Alamein Intl', lat: 30.9264, lon: 28.4608 },
    HEAT: { name: 'Asyut Intl', lat: 27.0465, lon: 31.0119 },
    HEBA: { name: 'Borg el Arab', lat: 30.9177, lon: 29.6964 },
    HEPS: { name: 'Port Said', lat: 31.2794, lon: 32.2401 },
    HEMA: { name: 'Marsa Alam Intl', lat: 25.5571, lon: 34.5837 },
    HESN: { name: 'Aswan Intl', lat: 23.9644, lon: 32.8200 },
    HETB: { name: 'Taba Intl', lat: 29.5878, lon: 34.7781 },
    HEOC: { name: 'October', lat: 29.8122, lon: 30.8244 },
    HEAL: { name: 'El Alamein (military)', lat: 30.9272, lon: 28.4653 },
    HEGR: { name: 'El Gora', lat: 31.0686, lon: 34.1294 },
    HEKG: { name: 'El Kharga', lat: 25.4736, lon: 30.5908 },
    HEDK: { name: 'Dakhla', lat: 25.4117, lon: 29.0031 },
    HEFN: { name: 'Faiyum', lat: 29.3567, lon: 30.8728 },
    HEMM: { name: 'Marsa Matruh', lat: 31.3253, lon: 27.2217 },
    HESW: { name: 'Siwa', lat: 29.3458, lon: 25.5067 },
    HEBR: { name: 'Shark el-Owainat', lat: 24.2833, lon: 29.1167 },
    HEAZ: { name: 'Almaza (military)', lat: 30.0919, lon: 31.3600 },
    OBBI: { name: 'Bahrain Intl', lat: 26.2708, lon: 50.6336 },
    OERK: { name: 'Riyadh King Khalid', lat: 24.9576, lon: 46.6988 },
    OEJN: { name: 'Jeddah King Abdulaziz', lat: 21.6796, lon: 39.1565 },
    OMDB: { name: 'Dubai Intl', lat: 25.2528, lon: 55.3644 },
    OMAA: { name: 'Abu Dhabi Intl', lat: 24.4330, lon: 54.6511 },
    OTHH: { name: 'Doha Hamad', lat: 25.2731, lon: 51.6081 },
    OKBK: { name: 'Kuwait Intl', lat: 29.2266, lon: 47.9689 },
    LTFM: { name: 'Istanbul', lat: 41.2753, lon: 28.7519 },
    LGAV: { name: 'Athens', lat: 37.9364, lon: 23.9445 },
    LGRP: { name: 'Rhodes', lat: 36.4054, lon: 28.0862 },
    HLLT: { name: 'Tripoli', lat: 32.6635, lon: 13.1590 },
    HSSK: { name: 'Khartoum', lat: 15.5895, lon: 32.5532 },
    LIRF: { name: 'Rome Fiumicino', lat: 41.8003, lon: 12.2389 },
    EGLL: { name: 'London Heathrow', lat: 51.4700, lon: -0.4543 },
    LFPG: { name: 'Paris CDG', lat: 49.0097, lon: 2.5479 }
  };

  function lookupAirport(icao) {
    if (!/^[A-Za-z]{4}$/.test(icao)) return Promise.resolve(null);
    var key = icao.toUpperCase();
    if (AIRPORTS[key]) return Promise.resolve({ icao: key, name: AIRPORTS[key].name, lat: AIRPORTS[key].lat, lon: AIRPORTS[key].lon });
    if (airportCache[key]) return Promise.resolve(airportCache[key]);
    var url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(key + ' airport');
    return fetchJson(url, 9000).then(function (arr) {
      if (!arr || !arr.length) return null;
      var res = { icao: key, name: arr[0].display_name ? arr[0].display_name.split(',')[0] : key, lat: parseFloat(arr[0].lat), lon: parseFloat(arr[0].lon) };
      airportCache[key] = res; saveCaches();
      return res;
    }).catch(function () { return null; });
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
