/* M.B Radar - interface: i18n, panels, search, detail sheet */
(function (global) {
  'use strict';

  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem('mbradar.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('mbradar.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  var T = {
    ar: {
      subtitle: 'رادار الطيران المباشر',
      updated: 'آخر تحديث', updating: 'جارٍ التحديث…', seconds: 'ث', noPlanes: 'لا توجد طائرات في هذا النطاق الآن',
      offline: 'تعذر الاتصال بالبيانات', stale: 'بيانات قديمة', aircraft: 'طائرة', near: 'حول',
      callsign: 'الكول ساين', reg: 'التسجيل', type: 'النوع', alt: 'الارتفاع', gs: 'السرعة الأرضية', hdg: 'الاتجاه',
      vs: 'معدل الصعود', sqk: 'سكووك', dist: 'المسافة', brg: 'الاتجاه', ft: 'قدم', kt: 'عقدة', fpm: 'قدم/دقيقة', nm: 'ميل بحري',
      route: 'المسار', routeNote: 'من adsbdb — المسار المعلن، وليس الخط الجوي', routeUnknown: 'المسار غير معروف من المصدر',
      airline: 'شركة', airway: 'أقرب خط جوي على شارت AIP', airwayNone: 'لا يوجد خط جوي قريب معروف على الشارت',
      inference: 'استنتاج من موقع لافتة الخط على الشارت، وليس مسارًا مخططًا',
      nearestPt: 'أقرب نقطة تقارير', fromYou: 'من موقعك', fromMap: 'من مركز الخريطة', locate: 'استخدم موقعي',
      follow: 'تتبّع', center: 'توسيط', search: 'بحث', searchPh: 'كول ساين أو تسجيل أو نوع', airportPh: 'كود مطار ICAO (HECA)',
      go: 'اذهب', noResults: 'لا نتائج', airportNotFound: 'المطار غير معروف', layers: 'الطبقات',
      chart: 'شارت AIP (الخطوط الجوية)', points: 'نقاط التقارير', trails: 'مسارات الطائرات', labels: 'أسماء الطائرات',
      aviation: 'أسماء الحقول بالإنجليزي', rate: 'تحديث كل', sec: 'ثانية', budget: 'استهلاك اليوم',
      sources: 'البيانات: adsb.lol و adsb.fi (ADS-B مجاني). المسارات: adsbdb. الشارت: AIP مصر ENR 6-1 (2025).',
      hint: 'اضغط على أي طائرة لعرض بياناتها', following: 'تتبّع',
      planesNear: 'طائرات حول', selectPlane: 'اختر طائرة من القائمة',
      snapshot: 'لقطة محفوظة', cache: 'آخر مواقع محفوظة على الجهاز', source: 'المصدر',
      staleNote: 'ليست مباشرة', routeSearching: 'جارٍ البحث عن المسار…', lastSeen: 'آخر إشارة',
      tapRetry: 'اضغط للتحديث', offlineHint: 'تعذر الوصول إلى بيانات الطيران — اضغط هنا للمحاولة مرة أخرى'
    },
    en: {
      subtitle: 'Live flight radar',
      updated: 'Last updated', updating: 'Updating…', seconds: 's', noPlanes: 'No aircraft in this area right now',
      offline: 'Feed unreachable', stale: 'Stale data', aircraft: 'aircraft', near: 'near',
      callsign: 'CALLSIGN', reg: 'REG', type: 'TYPE', alt: 'ALT', gs: 'GS', hdg: 'HDG',
      vs: 'V/S', sqk: 'SQK', dist: 'DIST', brg: 'BRG', ft: 'ft', kt: 'kt', fpm: 'fpm', nm: 'nm',
      route: 'Route', routeNote: 'from adsbdb - the filed city pair, not the airway', routeUnknown: 'Route not known from the source',
      airline: 'Airline', airway: 'Nearest airway on the AIP chart', airwayNone: 'No charted airway label nearby',
      inference: 'inferred from the chart label position, not the filed route',
      nearestPt: 'Nearest reporting point', fromYou: 'from you', fromMap: 'from map centre', locate: 'Use my location',
      follow: 'Follow', center: 'Centre', search: 'Search', searchPh: 'callsign, registration or type', airportPh: 'Airport ICAO (HECA)',
      go: 'Go', noResults: 'No results', airportNotFound: 'Airport not found', layers: 'Layers',
      chart: 'AIP chart (airways)', points: 'Reporting points', trails: 'Aircraft trails', labels: 'Aircraft labels',
      aviation: 'English aviation labels', rate: 'Refresh every', sec: 's', budget: "Today's usage",
      sources: 'Data: adsb.lol and adsb.fi (free ADS-B). Routes: adsbdb. Chart: Egypt AIP ENR 6-1 (2025).',
      hint: 'Tap any aircraft to see its details', following: 'Following',
      planesNear: 'Aircraft near', selectPlane: 'Pick an aircraft from the list',
      snapshot: 'saved snapshot', cache: 'last positions on this device', source: 'Source',
      staleNote: 'not live', routeSearching: 'Looking up the route…', lastSeen: 'LAST SEEN',
      tapRetry: 'tap to refresh', offlineHint: 'Flight data unreachable - tap here to try again'
    }
  };

  var lang = LS.get('lang', 'ar');
  var aviationEn = LS.get('aviationEn', false);
  var pointsData = null, airwaysData = null;
  var routeFor = null, routeResult = null;
  var geo = null, geoAsked = false;

  function t(k) { return (T[lang] && T[lang][k]) || T.en[k] || k; }
  function fld(k) { return aviationEn ? (T.en[k] || k) : t(k); }

  function el(id) { return document.getElementById(id); }

  function fmtInt(n) { return n == null ? '—' : Math.round(n).toLocaleString('en-US'); }
  function fmtAge(ts) {
    if (!ts) return '—';
    var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    return s + ' ' + t('seconds');
  }

  function setLang(next) {
    lang = next; LS.set('lang', next);
    document.documentElement.lang = next;
    document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
    el('btnLang').textContent = next === 'ar' ? 'EN' : 'ع';
    applyStrings();
    refreshDetail();
  }

  function applyStrings() {
    el('subtitle').textContent = t('subtitle');
    el('searchInput').placeholder = t('searchPh');
    el('airportInput').placeholder = t('airportPh');
    el('airportGo').textContent = t('go');
    el('lblChart').textContent = t('chart');
    el('lblPoints').textContent = t('points');
    el('lblTrails').textContent = t('trails');
    el('lblLabels').textContent = t('labels');
    el('lblAviation').textContent = t('aviation');
    el('lblRate').textContent = t('rate');
    el('dFollow').textContent = t('follow');
    el('dCenter').textContent = t('center');
    el('sourcesBlock').textContent = t('sources');
    var sel = el('selRate');
    for (var i = 0; i < sel.options.length; i++) {
      var v = sel.options[i].value;
      sel.options[i].textContent = v + ' ' + t('sec');
    }
    updateBudget();
    if (el('hint').dataset.keep !== '1') el('hint').textContent = t('hint');
  }

  var stateSource = { source: 'live', provider: '', ts: null };

  function clockOf(ts) {
    if (!ts) return '—';
    var d = new Date(ts);
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }

  function sourceLabel(source, provider, ts) {
    if (source === 'snapshot') return t('snapshot') + ' ' + clockOf(ts);
    if (source === 'cache') return t('cache') + ' ' + clockOf(ts);
    return provider || '';
  }

  function updateFeedState() {
    var elx = el('feedState');
    if (!elx) return;
    var s = stateSource;
    var parts = [t('source') + ': ' + sourceLabel(s.source, s.provider, s.ts)];
    if (s.ts) parts.push(t('updated') + ' ' + fmtAge(s.ts));
    if (s.source === 'snapshot' || s.source === 'cache') parts.push(t('staleNote'));
    elx.textContent = parts.join(' · ');
  }

  function updateBudget() {
    var b = Feed.budget();
    var parts = Feed.providers.map(function (p) {
      var used = b.used[p.id] || 0;
      var lim = p.dailyLimit ? ' / ' + p.dailyLimit : '';
      return p.name + ': ' + used + lim;
    });
    el('budgetInfo').textContent = t('budget') + ' — ' + parts.join(' · ');
  }

  function setRefreshing(on) {
    el('btnRefresh').classList.toggle('spin', !!on);
  }

  function status(count, provider, ts, stale, error, source) {
    var bar = el('statusbar'), txt = el('statusText'), meta = el('statusMeta');
    bar.classList.toggle('err', !!error);
    bar.classList.toggle('stale', !!stale && !error);
    if (error) {
      txt.textContent = t('offline');
      meta.textContent = t('tapRetry');
      var h = el('hint');
      h.classList.remove('hidden');
      h.dataset.keep = '1';
      h.textContent = t('offlineHint');
      h.onclick = function () { h.classList.add('hidden'); App.poll(true); };
    } else if (!count) {
      txt.textContent = t('noPlanes');
      meta.textContent = ts ? t('updated') + ' ' + fmtAge(ts) : '';
    } else {
      txt.textContent = count + ' ' + t('aircraft') + ' · ' + t('updated') + ' ' + fmtAge(ts);
      meta.textContent = sourceLabel(source, provider, ts);
      bar.classList.toggle('stale', source === 'snapshot' || source === 'cache');
    }
    stateSource = { source: source, provider: provider, ts: ts };
    updateFeedState();
    updateBudget();
  }

  function showDetail(hex) {
    var p = App.state.aircraft[hex];
    if (!p) return;
    el('detail').classList.remove('hidden');
    el('hint').classList.add('hidden');
    routeFor = null; routeResult = null;
    if (p.cs) {
      Feed.lookupRoute(p.cs).then(function (r) {
        if (App.state.selected !== hex) return;
        routeResult = r; routeFor = hex;
        renderRoute(p, r);
      });
    } else {
      renderRoute(p, null);
    }
    ensureGeo();
    refreshDetail();
  }

  function hideDetail() {
    el('detail').classList.add('hidden');
    App.state.following = false;
  }

  function renderRoute(p, r) {
    var box = el('dRoute');
    if (r && r.origin && r.dest) {
      var o = r.origin.iata || r.origin.icao || '?';
      var d = r.dest.iata || r.dest.icao || '?';
      box.innerHTML = '<b style="direction:ltr;display:inline-block">' + o + ' → ' + d + '</b>' +
        ' <span style="color:#93a7c0">' + esc(r.origin.name || '') + ' → ' + esc(r.dest.name || '') + '</span>' +
        (r.airline ? '<span style="color:#93a7c0"> · ' + esc(r.airline) + '</span>' : '') +
        '<span class="rlab">' + t('routeNote') + '</span>';
    } else if (r === null && routeFor === p.hex) {
      box.innerHTML = '<span style="color:#93a7c0">' + t('routeUnknown') + '</span>' +
        '<span class="rlab">' + t('routeNote') + '</span>';
    } else {
      box.innerHTML = '<span style="color:#93a7c0">' + t('routeSearching') + '</span>';
    }
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  function ref() {
    if (geo) return { p: geo, label: t('fromYou') };
    var c = App.map().getCenter();
    return { p: { lat: c.lat, lon: c.lng }, label: t('fromMap') };
  }

  function cell(k, v, unit) {
    return '<div class="cell"><div class="k">' + k + '</div><div class="v">' + v +
      (unit ? ' <small>' + unit + '</small>' : '') + '</div></div>';
  }

  function refreshDetail() {
    var hex = App.state.selected;
    if (!hex) return;
    var p = App.state.aircraft[hex];
    if (!p) { hideDetail(); return; }
    el('dCallsign').textContent = p.cs || p.hex.toUpperCase();
    el('dSub').textContent = [p.reg, p.type].filter(Boolean).join(' · ') || p.hex.toUpperCase();
    var r = ref();
    var dist = App.distanceNm(r.p, p.pos);
    var brg = App.bearingTo(r.p, p.pos);
    var g = '';
    g += cell(fld('alt'), p.alt == null ? '—' : fmtInt(p.alt), t('ft'));
    g += cell(fld('gs'), p.gs == null ? '—' : fmtInt(p.gs), t('kt'));
    g += cell(fld('hdg'), p.trk == null ? '—' : Math.round(p.trk) + '°', '');
    g += cell(fld('vs'), p.vs == null ? '—' : (p.vs > 0 ? '+' : '') + fmtInt(p.vs), t('fpm'));
    g += cell(fld('dist'), dist == null ? '—' : dist.toFixed(1), t('nm') + ' · ' + r.label);
    g += cell(fld('brg'), brg == null ? '—' : Math.round(brg) + '°', '');
    g += cell(fld('sqk'), p.squawk || '—', '');
    g += cell(fld('reg'), p.reg || '—', '');
    g += cell(t('lastSeen'), Math.max(0, Math.round((Date.now() - p.ts) / 1000)) + ' ' + t('seconds'), '');
    el('dGrid').innerHTML = g;
    renderAirway(p);
    updateBudget();
  }

  function ensureAirways() {
    if (airwaysData) return Promise.resolve(airwaysData);
    return fetch('data/airways.json').then(function (r) { return r.json(); }).then(function (d) { airwaysData = d; return d; });
  }

  function renderAirway(p) {
    var box = el('dAirway');
    ensureAirways().then(function (list) {
      var best = null;
      for (var i = 0; i < list.length; i++) {
        var a = list[i];
        var d = App.distanceNm({ lat: a.lat, lon: a.lon }, p.pos);
        if (d > 28) continue;
        var aligned = p.trk == null ? 0 : Math.min(Math.abs(((a.t - p.trk + 540) % 360) - 180), Math.abs(((a.t + 180 - p.trk + 540) % 360) - 180));
        var score = d + (aligned > 25 ? 20 : 0);
        if (!best || score < best.score) best = { d: d, a: a, score: score, aligned: aligned };
      }
      var html = '';
      if (best) {
        html = '<b style="direction:ltr">' + esc(best.a.d) + '</b> · ' + best.d.toFixed(0) + ' ' + t('nm') +
          ' <span style="color:#6f839c">(' + t('inference') + ')</span>';
      } else {
        html = '<span style="color:#6f839c">' + t('airwayNone') + '</span>';
      }
      // nearest reporting point from the chart
      if (pointsData) {
        var np = null;
        for (var j = 0; j < pointsData.length; j++) {
          var q = pointsData[j];
          var dd = App.distanceNm({ lat: q.lat, lon: q.lon }, p.pos);
          if (!np || dd < np.d) np = { d: dd, n: q.n };
        }
        if (np && np.d < 90) html += '<br>' + t('nearestPt') + ': <b style="direction:ltr">' + esc(np.n) + '</b> ' + np.d.toFixed(0) + ' ' + t('nm');
      }
      box.innerHTML = html;
    });
  }

  function ensureGeo() {
    if (geo || geoAsked || !navigator.geolocation) return;
    geoAsked = true;
    navigator.geolocation.getCurrentPosition(function (pos) {
      geo = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      refreshDetail();
    }, function () {}, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
  }

  // ---- search ----
  function renderResults(items, meta) {
    var box = el('searchResults');
    if (!items.length) { box.innerHTML = '<div class="empty">' + t('noResults') + '</div>'; return; }
    box.innerHTML = items.map(function (it, i) {
      return '<div class="result" data-i="' + i + '"><span class="r1">' + esc(it.title) + '</span><span class="r2">' + esc(it.sub) + '</span></div>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('.result'), function (node) {
      node.addEventListener('click', function () {
        var it = items[+node.dataset.i];
        it.act();
      });
    });
  }

  function searchAircraft(q) {
    q = q.trim().toUpperCase();
    var list = Object.keys(App.state.aircraft).map(function (h) { return App.state.aircraft[h]; });
    if (q) {
      list = list.filter(function (p) {
        return (p.cs || '').toUpperCase().indexOf(q) >= 0 || (p.reg || '').toUpperCase().indexOf(q) >= 0 ||
          (p.type || '').toUpperCase().indexOf(q) >= 0 || (p.hex || '').toUpperCase().indexOf(q) >= 0;
      });
    }
    list.sort(function (a, b) { return (a.cs || 'zzz').localeCompare(b.cs || 'zzz'); });
    list = list.slice(0, 40);
    var items = list.map(function (p) {
      var r = ref();
      var d = App.distanceNm(r.p, p.pos);
      return {
        title: p.cs || p.hex.toUpperCase(),
        sub: [p.type, fmtInt(p.alt) + 'ft', d.toFixed(0) + 'nm'].filter(Boolean).join(' · '),
        act: function () {
          el('searchpanel').classList.add('hidden');
          App.map().flyTo([p.pos.lat, p.pos.lon], 9, { duration: 0.7 });
          App.selectPlane(p.hex);
        }
      };
    });
    renderResults(items);
  }

  function aircraftNear(lat, lon, radiusNm, label) {
    var list = Object.keys(App.state.aircraft).map(function (h) { return App.state.aircraft[h]; })
      .map(function (p) { return { p: p, d: App.distanceNm({ lat: lat, lon: lon }, p.pos) }; })
      .filter(function (x) { return x.d <= radiusNm; })
      .sort(function (a, b) { return a.d - b.d; })
      .slice(0, 40);
    var items = list.map(function (x) {
      return {
        title: x.p.cs || x.p.hex.toUpperCase(),
        sub: [x.p.type, fmtInt(x.p.alt) + 'ft', x.d.toFixed(0) + 'nm'].filter(Boolean).join(' · '),
        act: function () {
          el('searchpanel').classList.add('hidden');
          App.map().flyTo([x.p.pos.lat, x.p.pos.lon], 9, { duration: 0.7 });
          App.selectPlane(x.p.hex);
        }
      };
    });
    renderResults(items);
    if (!items.length) {
      el('searchResults').innerHTML = '<div class="empty">' + t('noPlanes') + '</div>';
    }
  }

  function gotoAirport() {
    var code = (el('airportInput').value || '').trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) { el('searchResults').innerHTML = '<div class="empty">' + t('airportNotFound') + '</div>'; return; }
    el('searchResults').innerHTML = '<div class="empty">…</div>';
    Feed.lookupAirport(code).then(function (a) {
      if (!a) { el('searchResults').innerHTML = '<div class="empty">' + t('airportNotFound') + '</div>'; return; }
      App.flyTo(a.lat, a.lon, 8);
      setTimeout(function () { aircraftNear(a.lat, a.lon, 70); }, 1400);
    });
  }

  function init() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    el('btnLang').textContent = lang === 'ar' ? 'EN' : 'ع';
    applyStrings();

    el('btnLang').addEventListener('click', function () { setLang(lang === 'ar' ? 'en' : 'ar'); });
    el('btnRefresh').addEventListener('click', function () { App.poll(true); });
    el('btnSearch').addEventListener('click', function () {
      var p = el('searchpanel');
      p.classList.toggle('hidden');
      if (!p.classList.contains('hidden')) { el('searchInput').focus(); searchAircraft(el('searchInput').value); }
    });
    el('searchClose').addEventListener('click', function () { el('searchpanel').classList.add('hidden'); });
    el('searchInput').addEventListener('input', function (e) { searchAircraft(e.target.value); });
    el('airportGo').addEventListener('click', gotoAirport);
    el('airportInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') gotoAirport(); });

    el('btnLayers').addEventListener('click', function () { el('layerspanel').classList.toggle('hidden'); });

    var opts = App.state.opts;
    var saved = LS.get('opts', null);
    if (saved) for (var k in saved) if (k in opts) opts[k] = saved[k];
    opts.aviation = aviationEn;
    aviationEn = !!opts.aviation;

    function syncToggles() {
      el('tgChart').checked = !!opts.chart;
      el('tgPoints').checked = !!opts.points;
      el('tgTrails').checked = !!opts.trails;
      el('tgLabels').checked = !!opts.labels;
      el('tgAviation').checked = !!opts.aviation;
      App.setChartLayer(!!opts.chart);
      App.setPointsLayer(!!opts.points);
      LS.set('opts', opts);
    }
    ['chart', 'points', 'trails', 'labels'].forEach(function (key) {
      el('tg' + key.charAt(0).toUpperCase() + key.slice(1)).addEventListener('change', function (e) {
        opts[key] = e.target.checked; syncToggles();
      });
    });
    el('tgAviation').addEventListener('change', function (e) {
      opts.aviation = e.target.checked; aviationEn = opts.aviation; LS.set('aviationEn', opts.aviation); syncToggles(); refreshDetail();
    });

    var rate = LS.get('pollMs', 20000);
    el('selRate').value = String(rate / 1000);
    App.setPollMs(rate);
    el('selRate').addEventListener('change', function (e) {
      var ms = parseInt(e.target.value, 10) * 1000;
      LS.set('pollMs', ms); App.setPollMs(ms);
    });

    el('dClose').addEventListener('click', function () { App.hideDetail(); });
    el('dFollow').addEventListener('click', function () {
      App.state.following = !App.state.following;
      el('dFollow').classList.toggle('active', App.state.following);
    });
    el('dCenter').addEventListener('click', function () {
      var p = App.state.aircraft[App.state.selected];
      if (p) App.map().flyTo([p.pos.lat, p.pos.lon], Math.max(8, App.map().getZoom()), { duration: 0.6 });
    });

    fetch('data/points.json').then(function (r) { return r.json(); }).then(function (d) { pointsData = d; });
    ensureAirways();
    syncToggles();

    setInterval(function () {
      if (App.state.lastUpdate && !App.state.error) status(App.aircraftCount(), App.state.provider, App.state.lastUpdate, App.state.stale, false, App.state.source);
      updateFeedState();
      if (App.state.selected) refreshDetail();
    }, 1000);

    // first-run hint
    el('hint').textContent = t('hint');
    setTimeout(function () { el('hint').classList.add('hidden'); }, 9000);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  global.UI = {
    init: init,
    status: status,
    setRefreshing: setRefreshing,
    showDetail: showDetail,
    hideDetail: hideDetail,
    refreshDetail: refreshDetail
  };
})(window);
