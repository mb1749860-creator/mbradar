/* M.B Radar - map, aircraft canvas layer, polling and animation */
(function (global) {
  'use strict';

  var NM = 1852;

  var state = {
    aircraft: {},          // hex -> plane
    selected: null,
    trails: {},            // hex -> [{lat,lon,ts}]
    center: { lat: 31.2, lon: 29.95 },
    radius: 250,
    pollMs: 20000,
    lastUpdate: null,
    provider: '',
    stale: false,
    error: false,
    geo: null,
    following: false,
    opts: { chart: false, points: false, trails: true, labels: true, aviation: false }
  };

  var map, planesLayer, chartLayer = null, pointsLayer = null;

  // Egypt is about 720 nm tall, further than one 250 nm query reaches, so the
  // app cycles through overlapping regions and keeps what it already has.
  var REGIONS = [
    { lat: 31.2, lon: 29.9 },   // Alexandria / Delta / Cairo
    { lat: 28.0, lon: 31.0 },   // Middle Egypt
    { lat: 26.0, lon: 34.0 },   // Red Sea / Sinai south
    { lat: 23.5, lon: 32.5 }    // Aswan / far south
  ];
  var regionIdx = 0;

  function nextRegion() {
    var c = map ? map.getCenter() : null;
    if (c) {
      var best = 0, bestD = 1e9;
      for (var i = 0; i < REGIONS.length; i++) {
        var d = Math.hypot(REGIONS[i].lat - c.lat, (REGIONS[i].lon - c.lng) * 0.87);
        if (d < bestD) { bestD = d; best = i; }
      }
      // if the map is looking at one region, keep asking for that one most of the time
      if (bestD < 3 && (regionIdx % 3 !== 2)) return REGIONS[best];
    }
    var r = REGIONS[regionIdx % REGIONS.length];
    regionIdx++;
    return r;
  }

  // Simple top-down aeroplane silhouette, drawn from scratch (nose at y=-1).
  var PLANE_PATH = [
    [0, -1.0], [0.10, -0.62], [0.10, -0.28], [0.95, 0.18], [0.95, 0.34],
    [0.11, 0.16], [0.11, 0.52], [0.34, 0.70], [0.34, 0.82], [0, 0.72],
    [-0.34, 0.82], [-0.34, 0.70], [-0.11, 0.52], [-0.11, 0.16], [-0.95, 0.34],
    [-0.95, 0.18], [-0.10, -0.28], [-0.10, -0.62]
  ];

  function altColor(ft) {
    if (ft == null) return '#8fa4bd';
    if (ft < 3000) return '#ff9f45';
    if (ft < 10000) return '#ffd166';
    if (ft < 18000) return '#8be08b';
    if (ft < 26000) return '#57d4c4';
    if (ft < 34000) return '#4ea8ff';
    return '#b48cff';
  }

  function destPoint(lat, lon, brgDeg, distNm) {
    var R = 6371, d = distNm * 1.852 / R, b = brgDeg * Math.PI / 180;
    var la1 = lat * Math.PI / 180, lo1 = lon * Math.PI / 180;
    var la2 = Math.asin(Math.sin(la1) * Math.cos(d) + Math.cos(la1) * Math.sin(d) * Math.cos(b));
    var lo2 = lo1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la1), Math.cos(d) - Math.sin(la1) * Math.sin(la2));
    return { lat: la2 * 180 / Math.PI, lon: ((lo2 * 180 / Math.PI + 540) % 360) - 180 };
  }

  function distanceNm(a, b) {
    var R = 3440.065;
    var la1 = a.lat * Math.PI / 180, la2 = b.lat * Math.PI / 180;
    var dla = la2 - la1, dlo = (b.lon - a.lon) * Math.PI / 180;
    var h = Math.sin(dla / 2) * Math.sin(dla / 2) + Math.cos(la1) * Math.cos(la2) * Math.sin(dlo / 2) * Math.sin(dlo / 2);
    return 2 * Math.asin(Math.sqrt(h)) * R;
  }

  function bearingTo(a, b) {
    var la1 = a.lat * Math.PI / 180, la2 = b.lat * Math.PI / 180, dlo = (b.lon - a.lon) * Math.PI / 180;
    var y = Math.sin(dlo) * Math.cos(la2);
    var x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dlo);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  var PlanesLayer = L.Layer.extend({
    onAdd: function (m) {
      this._map = m;
      var c = this._canvas = L.DomUtil.create('canvas', 'planes-canvas');
      c.style.position = 'absolute';
      c.style.pointerEvents = 'none';
      m.getPanes().overlayPane.appendChild(c);
      this._ctx = c.getContext('2d');
      this._resize();
      m.on('resize move zoom viewreset', this._resize, this);
      this._running = true;
      this._frame();
    },
    onRemove: function (m) {
      this._running = false;
      L.DomUtil.remove(this._canvas);
      m.off('resize move zoom viewreset', this._resize, this);
    },
    _resize: function () {
      if (!this._map) return;
      var s = this._map.getSize(), dpr = Math.min(window.devicePixelRatio || 1, 2);
      this._canvas.width = Math.round(s.x * dpr);
      this._canvas.height = Math.round(s.y * dpr);
      this._canvas.style.width = s.x + 'px';
      this._canvas.style.height = s.y + 'px';
      this._dpr = dpr;
      L.DomUtil.setPosition(this._canvas, this._map.containerPointToLayerPoint([0, 0]));
    },
    _frame: function () {
      if (!this._running) return;
      var self = this;
      this.draw();
      requestAnimationFrame(function () { self._frame(); });
    },
    draw: function () {
      var ctx = this._ctx, m = this._map;
      if (!ctx || !m) return;
      var dpr = this._dpr || 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
      ctx.scale(dpr, dpr);
      L.DomUtil.setPosition(this._canvas, m.containerPointToLayerPoint([0, 0]));
      var zoom = m.getZoom();
      var now = Date.now();

      // trails first
      if (state.opts.trails) {
        Object.keys(state.aircraft).forEach(function (hex) {
          var p = state.aircraft[hex];
          var tr = state.trails[hex];
          if (!tr || tr.length < 2) return;
          var isSel = state.selected === hex;
          if (!isSel && zoom < 7 && tr.length < 4) return;
          ctx.beginPath();
          for (var i = 0; i < tr.length; i++) {
            var pt = m.latLngToContainerPoint([tr[i].lat, tr[i].lon]);
            if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
          }
          ctx.strokeStyle = isSel ? 'rgba(255,255,255,.85)' : 'rgba(120,190,255,.30)';
          ctx.lineWidth = isSel ? 2 : 1.2;
          ctx.stroke();
        });
      }

      var entries = Object.keys(state.aircraft);
      var labelBoxes = [];
      for (var k = 0; k < entries.length; k++) {
        var p = state.aircraft[entries[k]];
        if (p.pos == null) continue;
        var cpt = m.latLngToContainerPoint([p.pos.lat, p.pos.lon]);
        if (cpt.x < -60 || cpt.y < -60 || cpt.x > m.getSize().x + 60 || cpt.y > m.getSize().y + 60) continue;
        var sel = state.selected === p.hex;
        var size = sel ? 15 : (zoom >= 9 ? 13 : zoom >= 7 ? 11 : 9.5);
        var age = (now - p.ts) / 1000;
        var alpha = age > 90 ? 0.35 : age > 45 ? 0.65 : 1;

        ctx.save();
        ctx.translate(cpt.x, cpt.y);
        ctx.rotate((p.trk || 0) * Math.PI / 180);
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        PLANE_PATH.forEach(function (pt, i) {
          var x = pt[0] * size, y = pt[1] * size;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = altColor(p.alt);
        ctx.fill();
        ctx.lineJoin = 'round';
        ctx.lineWidth = sel ? 1.8 : 0.9;
        ctx.strokeStyle = sel ? '#ffffff' : 'rgba(3,8,15,.85)';
        ctx.stroke();
        ctx.restore();

        if (sel) {
          ctx.beginPath();
          ctx.arc(cpt.x, cpt.y, size + 7, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255,255,255,.55)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }

        if ((state.opts.labels && zoom >= 7) || sel) {
          if (p.cs) {
            var w = ctx.measureText(p.cs).width;
            var box = { x0: cpt.x - w / 2 - 2, x1: cpt.x + w / 2 + 2, y0: cpt.y - size - 16, y1: cpt.y - size - 4 };
            var hit = false;
            for (var bi = 0; bi < labelBoxes.length; bi++) {
              var b = labelBoxes[bi];
              if (box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0) { hit = true; break; }
            }
            if (!hit || sel) {
              labelBoxes.push(box);
              ctx.globalAlpha = Math.min(1, alpha + 0.1);
              ctx.font = '10px -apple-system,Segoe UI,Arial';
              ctx.fillStyle = sel ? '#ffffff' : 'rgba(207,224,242,.92)';
              ctx.textAlign = 'center';
              ctx.fillText(p.cs, cpt.x, cpt.y - size - 5);
              ctx.globalAlpha = 1;
            }
          }
        }
      }
    }
  });

  function tick(now) {
    Object.keys(state.aircraft).forEach(function (hex) {
      var p = state.aircraft[hex];
      if (p.pos == null) return;
      if (p._ft == null) p._ft = now;
      var dt = Math.max(0, Math.min(3, (now - p._ft) / 1000));
      p._ft = now;
      if (p.gs && p.trk != null && dt > 0 && (now - p.ts) < 120000) {
        var step = p.gs * dt / 3600; // nautical miles in dt
        var np = destPoint(p.pos.lat, p.pos.lon, p.trk, step);
        p.pos = np;
      }
    });
    if (state.following && state.selected && state.aircraft[state.selected] && state.aircraft[state.selected].pos) {
      var q = state.aircraft[state.selected].pos;
      map.panTo([q.lat, q.lon], { animate: false });
    }
    requestAnimationFrame(tick);
  }

  function merge(list) {
    var now = Date.now();
    var seen = {};
    list.forEach(function (a) {
      seen[a.hex] = 1;
      var prev = state.aircraft[a.hex];
      var p = a;
      if (prev && prev.pos && (now - prev.ts) < 60000) {
        // keep animation smooth: start from where we drew it, then snap on next frames
        p.pos = { lat: a.lat, lon: a.lon };
      } else {
        p.pos = { lat: a.lat, lon: a.lon };
      }
      p.ts = now;
      p._ft = null;
      state.aircraft[a.hex] = p;
      // trail
      var tr = state.trails[a.hex] || (state.trails[a.hex] = []);
      var last = tr[tr.length - 1];
      if (!last || distanceNm(last, a) > 0.6) {
        tr.push({ lat: a.lat, lon: a.lon, ts: now });
        if (tr.length > 30) tr.shift();
      }
      while (tr.length && now - tr[0].ts > 20 * 60000) tr.shift();
    });
    // drop aircraft we stopped hearing about
    Object.keys(state.aircraft).forEach(function (hex) {
      if (!seen[hex]) {
        var age = now - state.aircraft[hex].ts;
        if (age > 4 * 60000) { delete state.aircraft[hex]; delete state.trails[hex]; }
      }
    });
  }

  var pollTimer = null, polling = false;

  function poll(force) {
    if (polling) return Promise.resolve();
    if (!force && document.hidden) return Promise.resolve();
    polling = true;
    var region = nextRegion();
    UI.setRefreshing(true);
    var settled = false;
    // If the live feeds are slow, show the repo snapshot after 2.5 s instead of a blank map.
    var snapTimer = setTimeout(function () {
      if (settled) return;
      Feed.fetchSnapshot().then(function (res) {
        if (settled || !res.aircraft.length) return;
        merge(res.aircraft);
        state.lastUpdate = res.ts;
        state.provider = 'snapshot';
        state.source = 'snapshot';
        state.stale = true;
        UI.status(aircraftCount(), 'snapshot', res.ts, true, false, 'snapshot');
      }).catch(function () {});
    }, 2500);
    return Feed.fetchTraffic(region.lat, region.lon, state.radius).then(function (res) {
      settled = true; clearTimeout(snapTimer);
      merge(res.aircraft);
      state.lastUpdate = res.ts;
      state.provider = res.provider;
      state.stale = !!res.stale;
      state.source = res.source || 'live';
      state.error = false;
      UI.status(aircraftCount(), res.provider, res.ts, res.stale, false, state.source);
      UI.refreshDetail();
    }).catch(function () {
      settled = true; clearTimeout(snapTimer);
      state.error = true;
      state.source = 'error';
      UI.status(aircraftCount(), '', state.lastUpdate, state.stale, true, 'error');
    }).then(function () {
      polling = false;
      UI.setRefreshing(false);
      schedule();
    });
  }

  function schedule() {
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = setTimeout(function () { poll(false); }, document.hidden ? 120000 : state.pollMs);
  }

  function aircraftCount() { return Object.keys(state.aircraft).length; }

  function selectPlane(hex) {
    state.selected = hex;
    UI.showDetail(hex);
  }

  function nearestPlane(latlng) {
    var best = null, bestD = 1e9;
    var pt = map.latLngToContainerPoint(latlng);
    Object.keys(state.aircraft).forEach(function (hex) {
      var p = state.aircraft[hex];
      if (!p.pos) return;
      var q = map.latLngToContainerPoint([p.pos.lat, p.pos.lon]);
      var d = Math.hypot(q.x - pt.x, q.y - pt.y);
      if (d < bestD) { bestD = d; best = hex; }
    });
    return bestD <= 18 ? best : null;
  }

  function init() {
    map = L.map('map', {
      center: [state.center.lat, state.center.lon],
      zoom: 6,
      zoomControl: false,
      attributionControl: true,
      worldCopyJump: true,
      preferCanvas: true
    });
    var blank = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    var tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 13, minZoom: 3, keepBuffer: 4, updateWhenIdle: false,
      errorTileUrl: blank,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);
    tiles.getContainer().classList.add('dark-tiles');

    planesLayer = new PlanesLayer();
    map.addLayer(planesLayer);

    // first paint: whatever this device saw last time, then refresh
    var cached = Feed.cachedPositions();
    if (cached) {
      merge(cached.aircraft);
      state.lastUpdate = cached.ts;
      state.source = 'cache';
      UI.status(aircraftCount(), cached.provider, cached.ts, true, false, 'cache');
    }

    map.on('click', function (e) {
      var hex = nearestPlane(e.latlng);
      if (hex) selectPlane(hex); else { state.selected = null; UI.hideDetail(); }
    });
    map.on('moveend', function () {
      var c = map.getCenter();
      var moved = distanceNm(state.center, { lat: c.lat, lon: c.lon });
      if (moved > 120) {
        state.center = { lat: c.lat, lon: c.lon };
        poll(true);
      }
    });

    requestAnimationFrame(tick);
    UI.init();
    poll(true);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) poll(false);
    });
  }

  global.App = {
    state: state,
    map: function () { return map; },
    poll: poll,
    selectPlane: selectPlane,
    hideDetail: function () { state.selected = null; state.following = false; UI.hideDetail(); },
    aircraftCount: aircraftCount,
    distanceNm: distanceNm,
    bearingTo: bearingTo,
    altColor: altColor,
    setChartLayer: function (on) {
      if (on && !chartLayer) {
        chartLayer = L.imageOverlay('data/chart-overlay.webp?v=11', [[21.64, 22.47], [35.28, 39.16]], {
          opacity: 0.55, interactive: false, className: 'chart-overlay'
        });
      }
      if (chartLayer) { if (on) chartLayer.addTo(map); else map.removeLayer(chartLayer); }
    },
    setPointsLayer: function (on) {
      if (!pointsLayer) {
        pointsLayer = L.layerGroup();
        fetch('data/points.json').then(function (r) { return r.json(); }).then(function (pts) {
          pts.forEach(function (p) {
            var m = L.circleMarker([p.lat, p.lon], { radius: 2.2, color: '#7fb6e8', weight: 1, fillOpacity: 0.85, opacity: 0.85 });
            m.bindTooltip(p.n, { permanent: true, direction: 'top', className: 'chart-label', offset: [0, -3] });
            pointsLayer.addLayer(m);
          });
        });
      }
      if (on) pointsLayer.addTo(map); else map.removeLayer(pointsLayer);
    },
    flyTo: function (lat, lon, zoom) {
      map.flyTo([lat, lon], zoom || 8, { duration: 0.8 });
      state.center = { lat: lat, lon: lon };
      setTimeout(function () { poll(true); }, 900);
    },
    setPollMs: function (ms) { state.pollMs = ms; schedule(); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
