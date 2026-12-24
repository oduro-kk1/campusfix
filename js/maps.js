/* The KNUST map: 3D on satellite or street ground, exact pins, directions and the campus fence.
   Leaflet draws a flat map instead when a device cannot run 3D. */
'use strict';

const LEAFLET = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min';
const ESRI = n => `https://server.arcgisonline.com/ArcGIS/rest/services/${n}/MapServer/tile/{z}/{y}/{x}`;
const NEAR = 300;
const metres = (a, b) => Math.hypot((a.lat - b.lat) * 110574, (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180));
const dist = m => m < 950 ? `${Math.max(5, Math.round(m / 5) * 5)} m` : `${(m / 1000).toFixed(1)} km`;
const nearest = p => Object.entries(PLACES).map(([n, q]) => [n, metres(p, q)]).sort((a, b) => a[1] - b[1])[0];
const reportPoint = r => r.pos || PLACES[r.location] || null;
const google = p => ({
  directions: `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${p.lat}%2C${p.lng}`,
  street: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat}%2C${p.lng}`,
});
const dirButtons = (p, label) => `<div class="row map-acts"><button type="button" class="btn primary" data-dir="${p.lat},${p.lng}" data-label="${esc(label)}">Directions</button>
  <a class="btn" target="_blank" rel="noopener" href="${google(p).street}">Street View</a></div>`;

/* Take the best reading within 12 seconds; the first one is often poor. */
function locate() {
  if (here.demo) return new Promise(ok => setTimeout(ok, 300, { ...PLACES['Prempeh II Library'], acc: 10 }));
  return new Promise(ok => {
    if (!navigator.geolocation) return ok({ problem: 'missing' });
    let best = null, watch;
    const finish = problem => { clearTimeout(timer); navigator.geolocation.clearWatch(watch); ok(best || { problem }); };
    const timer = setTimeout(() => finish('missing'), 12000);
    watch = navigator.geolocation.watchPosition(({ coords: c }) => {
      if (!best || c.accuracy < best.acc) best = { lat: c.latitude, lng: c.longitude, acc: Math.round(c.accuracy) };
      if (c.accuracy <= 25) finish();
    }, e => { if (e.code === 1) { best = null; finish('denied'); } else if (e.code === 2) finish('missing'); }, { enableHighAccuracy: true, maximumAge: 0 });
  });
}
const LOCATE_HELP = {
  denied: 'Location is blocked. Allow it for this site in your browser, then try again.',
  missing: 'We could not find your location. Turn on location, move near a window or outside, then try again.',
};
const tooFar = fix => fix.acc > 1500 ? 'Your location is too rough to use. Try a phone with location turned on.' : offCampus(fix) > VICINITY && `You are about ${dist(offCampus(fix))} from the KNUST campus.`;
/* Resolves to '' when the person is around KNUST, or to the reason they are not. */
async function checkHere() {
  const fix = await locate(), why = fix.problem ? LOCATE_HELP[fix.problem] : tooFar(fix);
  if (!why) here.pass();
  return why || '';
}

const maps = (() => {
  const el = document.createElement('div');
  el.className = 'geo';
  let opts = {}, base = {}, fresh = true, van = null, box = null, view = 'satellite', map = null, loading = null, pins, tiles, me, spotMark, line, route = null, watch = null, fitted = '', turn = 0, flat = false;
  const part = s => box && $(s, box);
  const say = text => { const p = part('.map-say'); if (p) p.textContent = text || ''; };
  const kindOf = c => c?.pending ? 'pending' : c?.progress ? 'progress' : c?.resolved ? 'resolved' : 'none';
  const is3 = () => !flat, ready = () => is3() ? c3.ready : !!map;
  const openAt = c => (c?.pending || 0) + (c?.progress || 0);

  function leaflet() {
    return loading ??= new Promise((ok, fail) => {
      document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: LEAFLET + '.css', crossOrigin: 'anonymous', integrity: 'sha384-c6Rcwz4e4CITMbu/NBmnNS8yN2sC3cUElMEMfP3vqqKFp7GOYaaBBCqmaWBjmkjb' }));
      document.head.append(Object.assign(document.createElement('script'), { src: LEAFLET + '.js', crossOrigin: 'anonymous', integrity: 'sha384-NElt3Op+9NBMCYaef5HxeJmU4Xeard/Lku8ek6hoPTvYkQPh3zLIrJP7KiRocsxO', onload: ok, onerror: fail }));
    }).catch(e => { loading = null; throw e; });
  }
  function build() {
    const edge = L.latLngBounds(BOUNDARY);
    map = L.map(el, { scrollWheelZoom: false, zoomSnap: .5, zoomControl: false, minZoom: 13, maxBounds: edge.pad(.35), maxBoundsViscosity: 1 });
    /* Shade everything outside KNUST. */
    const far = edge.pad(3);
    L.polygon([[far.getSouthWest(), far.getNorthWest(), far.getNorthEast(), far.getSouthEast()], BOUNDARY], { stroke: false, fillColor: '#10201a', fillOpacity: .5, interactive: false }).addTo(map);
    L.polygon(BOUNDARY, { color: '#FFC83D', weight: 3, fill: false, interactive: false }).addTo(map);
    L.control.zoom({ position: 'bottomleft' }).addTo(map);
    map.setView([CENTRE.lat, CENTRE.lng], 15);
    map.attributionControl.setPrefix(false);
    pins = L.layerGroup().addTo(map);
    map.on('focus click', () => map.scrollWheelZoom.enable());
    map.on('zoomend', () => { el.classList.toggle('close-up', map.getZoom() >= 16); el.classList.toggle('closest', map.getZoom() >= 17.5); });
    map.on('click', e => opts.onSpot && pin({ lat: e.latlng.lat, lng: e.latlng.lng }));
    /* Keyboard: arrows move the map, Enter drops the pin in the middle. */
    map.on('keydown', e => { if (e.originalEvent.key === 'Enter' && e.originalEvent.target === el && opts.onSpot) { e.originalEvent.preventDefault(); const c = map.getCenter(); pin({ lat: c.lat, lng: c.lng }); } });
  }
  function paint() {
    tiles?.remove();
    const street = view === 'street', osm = location.protocol !== 'file:';
    const [url, by, max] = !street ? [ESRI('World_Imagery'), 'Imagery &copy; Esri, Maxar, Earthstar Geographics', 19]
      : osm ? ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>', 19] : [ESRI('World_Street_Map'), 'Map &copy; Esri', 19];
    let bad = 0;
    tiles = L.tileLayer(url, { maxZoom: 20, maxNativeZoom: max, attribution: by }).on('tileerror', () => { if (++bad === 4) say('Some map pictures could not load. Check your connection, then try again. You can still search for a building by name.'); }).addTo(map);
    el.classList.toggle('sat', !street);
  }
  const mark = (p, html, size, anchor, label, z = 0) => {
    const m = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: 'gm', html, iconSize: size, iconAnchor: anchor }), alt: label, zIndexOffset: z }).addTo(pins);
    m.getElement()?.setAttribute('aria-label', label);
    return m;
  };
  function draw() {
    if (is3()) return c3.ready && c3.draw(opts, { choose: n => { if (!opts.report && (opts.onPick || opts.card)) choose(n); }, showReport, say, pin: opts.onSpot ? pin : null });
    if (!map) return;
    pins.clearLayers();
    if (!opts.report?.pos) for (const n of Object.keys(PLACES)) {
      const c = opts.counts?.[n];
      if (!c && opts.selected !== n) {
        if (opts.onSpot) L.marker([PLACES[n].lat, PLACES[n].lng], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'gm', html: `<span class="gdot"></span><span class="gname">${esc(n)}</span>`, iconSize: [12, 12], iconAnchor: [6, 6] }) }).addTo(pins);
        continue;
      }
      const k = kindOf(c), label = `${n}: ${openAt(c) ? plural(openAt(c), 'open fault') : 'no open faults'}`;
      const m = mark(PLACES[n], `<span class="gpin ${k} ${opts.selected === n ? 'on' : ''} ${fresh ? 'drop' : ''}" data-g="${esc(n)}"><b>${openAt(c) || (k === 'resolved' ? '✓' : '')}</b></span><span class="gname ${opts.tip && opts.selected === n ? 'tip' : ''}">${esc(opts.tip && opts.selected === n ? opts.tip : n)}</span>`, [44, 44], [22, 44], label, opts.selected === n ? 500 : 0);
      m.on('click', () => opts.report ? null : choose(n));
    }
    for (const r of opts.reports || []) if (r.pos) {
      const m = mark(r.pos, `<span class="shot ${r.status}">${r.photo ? `<img src="${esc(r.photo.data)}" alt="">` : icon(r.category)}</span>`, [56, 64], [28, 64], `${r.title}, exact spot`, 800);
      m.on('click', () => opts.report ? null : showReport(r));
    }
    fresh = false;
    spotMark?.remove(); spotMark = null;
    if (opts.onSpot && opts.spot) {
      const img = opts.photo?.();
      spotMark = L.marker([opts.spot.lat, opts.spot.lng], { draggable: true, autoPan: true, zIndexOffset: 1000, alt: 'Exact spot of the fault. Drag to adjust.',
        icon: L.divIcon({ className: 'gm', html: `<span class="shot spot">${img ? `<img src="${esc(img.data)}" alt="">` : icon('Other')}</span>`, iconSize: [56, 64], iconAnchor: [28, 64] }) }).addTo(map);
      spotMark.on('dragend', () => { const p = spotMark.getLatLng(); pin({ lat: p.lat, lng: p.lng }); });
    }
  }
  function fit() {
    if (!ready() || !(is3() ? c3.el : el).offsetWidth) return;
    is3() ? c3.resize() : map.invalidateSize({ animate: false });
    const target = opts.spot || (opts.report && reportPoint(opts.report)) || PLACES[opts.selected], id = target ? target.lat + ',' + target.lng : 'all';
    if (id === fitted || line) return;
    fitted = id;
    if (is3()) return target ? c3.look(target, opts.spot ? 18.5 : 17) : c3.all();
    if (target) map.setView([target.lat, target.lng], opts.spot || opts.report ? 18.5 : 17.5, { animate: false });
    else map.fitBounds(Object.values(PLACES).map(p => [p.lat, p.lng]), { paddingTopLeft: [24, 48], paddingBottomRight: [24, 12], animate: false });
  }
  async function show(next, remember) {
    if (!box) return;
    view = next;
    const mine = ++turn;
    if (remember) try { localStorage.setItem('campusfix.view', next); } catch { /* not kept */ }
    $$('[data-view]', box).forEach(b => b.setAttribute('aria-pressed', b.dataset.view === view));
    fitted = '';
    if (is3()) {
      part('[data-geo]').replaceChildren(c3.el);
      c3.el.classList.toggle('waiting', !c3.ready);
      try { await c3.load(); } catch {
        if (mine === turn && box) {
          flat = true; $$('[data-view]', box).forEach(b => { b.textContent = b.textContent.replace('3D ', ''); });
          await show(view); say('3D could not open here, so this is a flat map.');
        }
        return;
      }
      if (mine !== turn || !box) return;
      c3.el.classList.remove('waiting');
      c3.ground(view); draw(); fit(); if (route?.data) line_(route.data);
      return;
    }
    part('[data-geo]').replaceChildren(el);
    el.classList.toggle('waiting', !map);
    try { await leaflet(); } catch {
      if (mine === turn) { el.classList.remove('waiting'); say('The map could not load. Check your connection. You can still search for a building by name.'); }
      return;
    }
    if (mine !== turn || !box) return;
    if (!map) build();
    el.classList.remove('waiting');
    paint(); draw(); fit(); if (route?.data) line_(route.data);
  }
  function blocks() {
    const s = part('.blocks');
    if (!s) return;
    const at = s.scrollLeft;
    /* Where there are faults or, while pinning one, the buildings closest to the pin. */
    const list = opts.report ? [] : opts.onSpot ? (opts.spot ? Object.keys(PLACES).sort((a, b) => metres(opts.spot, PLACES[a]) - metres(opts.spot, PLACES[b])).slice(0, 6) : [])
      : Object.keys(PLACES).filter(n => opts.counts?.[n] || n === opts.selected).sort((a, b) => openAt(opts.counts?.[b]) - openAt(opts.counts?.[a]));
    s.hidden = !list.length;
    s.innerHTML = list.map(n => { const c = opts.counts?.[n], o = openAt(c);
      return `<button type="button" data-block="${esc(n)}" aria-pressed="${opts.selected === n}"><i class="dot ${kindOf(c)}"></i>${esc(n)}${o ? `<b>${o}<span class="sr"> open</span></b>` : ''}</button>`; }).join('');
    const on = $('[aria-pressed=true]', s);
    s.scrollLeft = on ? on.offsetLeft - (s.clientWidth - on.offsetWidth) / 2 : at;
  }
  function choose(loc) {
    if (opts.tip) { stopVan(); opts = { ...base }; fitted = ''; $$('[data-story]').forEach(b => b.setAttribute('aria-pressed', false)); }
    if (opts.onPick) return opts.onPick(loc);
    opts.selected = opts.selected === loc ? '' : loc;
    refresh(); card();
  }
  const setCard = html => { const c = part('.map-card'); if (!c) return; c.hidden = !html; c.innerHTML = html || ''; if (html) { c.classList.remove('rise-in'); void c.offsetWidth; c.classList.add('rise-in'); } };
  const cardHead = (t, close = true) => `<div class="between"><h2 tabindex="-1" id="map-title">${esc(t)}</h2>${close ? '<button type="button" class="link" data-card-close>Close</button>' : ''}</div>`;
  function card() {
    if (route) return drawRoute();
    const loc = opts.selected;
    if (opts.report) { const p = reportPoint(opts.report); return setCard(p && `${opts.report.pos ? `<p><strong>Exact spot pinned</strong> when this was reported${opts.report.pos.acc ? `, within about ${dist(opts.report.pos.acc)}` : ''}.</p>` : `<p>At ${esc(opts.report.location)}. No exact spot was pinned.</p>`}${dirButtons(p, placeName(opts.report))}`); }
    setCard(loc && opts.card ? `${cardHead(loc)}${opts.card(loc)}${PLACES[loc] ? dirButtons(PLACES[loc], loc) : ''}` : '');
    if (loc && opts.card) part('.map-card').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  }
  function showReport(r) {
    route = null; clearLine();
    setCard(`${cardHead(r.title)}<p class="sub">${r.id} / ${esc(fullLocation(r))}</p>${r.photo ? `<img class="spot-photo" src="${esc(r.photo.data)}" alt="Photo of the fault">` : ''}
      <p class="row">${badge(r)} <a href="#/app/${homeList()}/${r.id}"><strong>Open report</strong></a></p>${dirButtons(r.pos, r.title)}`);
  }
  function refresh() { if (!box) return; draw(); fit(); blocks(); }

  /* ---------- Exact spot ---------- */
  function pin(p) {
    if (offCampus(p) > PIN_SLACK) { draw(); return say('That spot is outside KNUST. Pin a place inside the yellow line.'); }
    const [loc, away] = nearest(p), close = away <= NEAR;
    fitted = p.lat + ',' + p.lng; // the person is already looking at this spot
    opts.onSpot(p, close ? loc : ELSEWHERE);
    say(close ? `Exact spot pinned, ${dist(away)} from ${loc}.${p.acc > 40 ? ` It could be off by ${dist(p.acc)}, so drag the pin if needed.` : ' Drag the pin to adjust it.'}` : 'Exact spot pinned. No listed building is close by.');
  }
  function dot(fix) {
    if (is3()) return c3.me(fix);
    me?.remove();
    me = L.marker([fix.lat, fix.lng], { icon: L.divIcon({ className: 'gm', html: '<span class="me"></span>', iconSize: [22, 22], iconAnchor: [11, 11] }), interactive: false, keyboard: false }).addTo(map);
  }
  async function findMe() {
    const at = box, b = part('[data-locate]');
    if (!at || b?.disabled) return;
    if (b) b.disabled = true;
    say('Finding your location…');
    const fix = await locate();
    if (b) b.disabled = false;
    if (at !== box) return;
    const far = !fix.problem && tooFar(fix);
    if (fix.problem || far) return say(`${far || LOCATE_HELP[fix.problem]}${opts.onSpot ? ' You can also tap the exact spot on the map.' : ''}`);
    if (!ready() || at !== box) return;
    dot(fix);
    if (opts.onSpot && offCampus(fix) > PIN_SLACK) return say(`You are ${dist(offCampus(fix))} outside the campus. Tap the exact spot of the fault inside the yellow line.`);
    if (opts.onSpot) { pin(fix); is3() ? c3.look(fix, 18.5) : map.setView([fix.lat, fix.lng], 18.5); return; }
    const [n, away] = nearest(fix);
    is3() ? c3.look(fix, 17) : map.setView([fix.lat, fix.lng], 17);
    say(`You are ${dist(away)} from ${n}.`);
  }

  /* ---------- Directions ---------- */
  const clearLine = () => { line?.remove(); line = null; c3.line(null); if (watch !== null) navigator.geolocation?.clearWatch(watch); watch = null; };
  const STARTS = () => [['me', 'My location'], ['gate', 'KNUST Main Entrance'], ...Object.keys(PLACES).map(n => [n, n])];
  const TURN = { left: 'Turn left', right: 'Turn right', 'slight left': 'Bear left', 'slight right': 'Bear right', 'sharp left': 'Turn sharp left', 'sharp right': 'Turn sharp right', straight: 'Go straight', uturn: 'Turn around' };
  const stepText = s => (s.maneuver.type === 'depart' ? 'Start walking' : s.maneuver.type === 'arrive' ? 'You have arrived' : TURN[s.maneuver.modifier] || 'Continue') + (s.name && s.maneuver.type !== 'arrive' ? ` on ${s.name}` : '');
  function drawRoute() {
    const r = route, d = r.data;
    setCard(`${cardHead('Walk to ' + r.label)}
      <div class="field"><label for="route-from">Start from</label><select id="route-from">${STARTS().map(([v, t]) => `<option value="${esc(v)}" ${v === r.from ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div role="status">${r.note ? `<p class="hint">${esc(r.note)}</p>` : ''}${d ? `<p class="eta"><strong>${Math.max(1, Math.round(d.duration / 60))} min</strong> ${dist(d.distance)} on foot</p>` : r.failed ? '<p>The route could not load. Try Google Maps instead.</p>' : '<p>Finding the route…</p>'}</div>
      ${d ? `<details><summary>Step by step</summary><ol class="steps">${d.steps.map(s => `<li>${esc(stepText(s))}${s.distance >= 5 ? ` <span>${dist(s.distance)}</span>` : ''}</li>`).join('')}</ol></details>` : ''}
      <div class="row map-acts"><a class="btn" target="_blank" rel="noopener" href="${google(r.to).directions}">Open in Google Maps</a></div>
      <p class="hint">Your start point is sent to an OpenStreetMap route service. CampusFix does not save it.</p>`);
  }
  function line_(d) {
    clearLine();
    const pts = d.points;
    if (is3()) { line = { remove() {} }; return c3.line(pts); }
    line = L.featureGroup([L.polyline(pts, { color: '#fff', weight: 9, opacity: .95 }), L.polyline(pts, { color: '#2A6FDB', weight: 5 })]).addTo(map);
    map.fitBounds(line.getBounds(), { padding: [36, 36], maxZoom: 18, animate: false });
  }
  async function go(to, label, from = 'me') {
    const at = box, r = route = { key: opts.key, to, label, from };
    const live = () => route === r && at === box;
    drawRoute(); $('#map-title')?.focus({ preventScroll: true });
    await (is3() ? c3.load() : leaflet()).catch(() => {});
    if (!live()) return;
    if (!ready()) { r.failed = true; return drawRoute(); }
    let start = from === 'gate' ? GATE : PLACES[from];
    if (from === 'me') {
      const fix = await locate();
      if (!live()) return;
      const why = fix.problem ? LOCATE_HELP[fix.problem] : tooFar(fix);
      if (why) { r.from = 'gate'; r.note = `${why} Showing the way from the main entrance.`; start = GATE; }
      else { start = fix; dot(fix); }
    }
    try {
      const q = p => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`;
      const res = await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${q(start)};${q(to)}?overview=full&geometries=geojson&steps=true`, { signal: AbortSignal.timeout(12000), referrerPolicy: 'strict-origin-when-cross-origin' });
      const w = (await res.json()).routes[0];
      r.data = { duration: w.duration, distance: w.distance, steps: w.legs[0].steps, points: w.geometry.coordinates.map(([x, y]) => [y, x]) };
    } catch { r.failed = true; }
    if (!live()) return;
    drawRoute();
    if (!r.data) return;
    line_(r.data);
    part('.stage').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
    if (r.from === 'me' && !here.demo) watch = navigator.geolocation.watchPosition(({ coords: c }) => dot({ lat: c.latitude, lng: c.longitude }), () => {}, { enableHighAccuracy: true });
  }

  function full(on) {
    if (!box) return;
    box.classList.toggle('full', on); document.body.classList.toggle('map-full', on);
    const b = part('[data-full]'); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen map');
    if (ready()) { is3() ? c3.resize() : map.invalidateSize({ animate: false }); if (!line) { fitted = ''; fit(); } }
  }
  document.addEventListener('click', e => {
    const t = s => e.target.closest?.(s);
    let b;
    if (!box?.contains(e.target)) return;
    if ((b = t('[data-view]'))) { say(''); show(b.dataset.view, true); }
    else if (t('[data-locate]')) findMe();
    else if (t('[data-full]')) full(!box.classList.contains('full'));
    else if ((b = t('[data-block]'))) { const n = b.dataset.block; choose(n); if (!document.activeElement || document.activeElement === document.body) part(`[data-block="${CSS.escape(n)}"]`)?.focus({ preventScroll: true }); }
    else if ((b = t('[data-dir]'))) { const [lat, lng] = b.dataset.dir.split(',').map(Number); go({ lat, lng }, b.dataset.label); }
    else if (t('[data-card-close]')) {
      const wasRoute = !!route;
      route = null; clearLine(); fitted = '';
      if (!wasRoute && opts.selected) { if (opts.onPick) return opts.onPick(opts.selected); opts.selected = ''; }
      refresh(); card(); part('[data-view][aria-pressed=true]').focus();
    }
  });
  document.addEventListener('change', e => { if (e.target.id === 'route-from' && route) go(route.to, route.label, e.target.value); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && box?.classList.contains('full')) { e.stopPropagation(); full(false); part('[data-full]').focus(); } }, true);
  /* Pointing at a report lights up its building, and the other way round. */
  document.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch' || !box) return;
    const n = e.target.closest('[data-loc]')?.dataset.loc || $('.gpin', e.target.closest('.gm, .p3') || document.createElement('i'))?.dataset.g;
    if (is3()) { if (!e.target.closest('.host3')) c3.hot(n); }
    $$('.gpin', el).forEach(p => p.classList.toggle('hot', p.dataset.g === n));
    if (!is3() || !e.target.closest('.host3')) $$('[data-loc]').forEach(r => r.classList.toggle('hot', r.dataset.loc === n));
  });

  /* ---------- One repair, told on the real map ---------- */
  const STORY = [['pending', 'Leaking tap reported'], ['pending', 'Kwame is on the way'], ['progress', 'Kwame is fixing it'], ['resolved', 'Fixed. Ama has been told.']];
  let storyStep = null;
  const stopVan = () => { clearInterval(van?.timer); van?.group?.remove(); if (van) { c3.walk(null); c3.line(null); } van = null; };
  function story(step) {
    const [status, tip] = STORY[step], loc = 'Aboagye Menyeh Complex';
    route = null; clearLine(); stopVan(); setCard('');
    opts = { ...base, counts: { [loc]: { pending: 0, progress: 0, resolved: 0, [status]: 1 } }, selected: loc, tip, reports: [] };
    refresh();
    if (!ready()) { storyStep = step; return; } // told again once the map is up
    if (step !== 1 && step !== 2) return;
    const end = STORY_WALK.length - 1, spot = p => ({ lat: p[0], lng: p[1] });
    const m = is3() ? { setLatLng: p => c3.walk(spot(p)) } : L.marker(STORY_WALK[step === 1 ? 0 : end], { interactive: false, keyboard: false, zIndexOffset: 900, icon: L.divIcon({ className: 'gm', html: `<span class="walker">${icon('Other')}</span>`, iconSize: [36, 36], iconAnchor: step === 1 ? [18, 18] : [-14, 30] }) });
    if (is3()) { van = {}; c3.walk(spot(STORY_WALK[step === 1 ? 0 : end])); if (step === 1) c3.line(STORY_WALK); }
    else van = { group: L.featureGroup(step === 1 ? [L.polyline(STORY_WALK, { color: '#fff', weight: 8 }), L.polyline(STORY_WALK, { color: '#2A6FDB', weight: 4 }), m] : [m]).addTo(map) };
    if (step !== 1) return;
    fitted = ''; if (!is3()) map.fitBounds(L.latLngBounds(STORY_WALK), { paddingTopLeft: [40, 60], paddingBottomRight: [100, 60], maxZoom: 18, animate: false });
    if (calm.matches) return m.setLatLng(STORY_WALK[end]);
    const legs = STORY_WALK.slice(1).map((p, i) => metres({ lat: p[0], lng: p[1] }, { lat: STORY_WALK[i][0], lng: STORY_WALK[i][1] })), all = legs.reduce((a, b) => a + b, 0), t0 = Date.now();
    van.timer = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / 3500);
      let go = k * all, i = 0;
      while (i < legs.length - 1 && go > legs[i]) go -= legs[i++];
      const f = Math.min(1, go / (legs[i] || 1)), a = STORY_WALK[i], b = STORY_WALK[i + 1];
      m.setLatLng([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      if (k === 1) clearInterval(van?.timer);
    }, 30);
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-story]');
    if (!b) return;
    $$('[data-story]').forEach(x => x.setAttribute('aria-pressed', x === b));
    story(+b.dataset.story);
    if (innerWidth < 1024) part('.stage')?.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
  });

  return {
    findMe, say, story, refresh() { fitted = ''; refresh(); },
    show, get view() { return view; },
    /* options: counts, selected, card(loc), onPick(loc), reports, report, spot, onSpot, exact, key */
    mount(options) {
      opts = { ...options }; base = { ...options }; fresh = true;
      box = $('.campus[data-map]');
      if (!box) return;
      if (route && route.key !== opts.key) route = null;
      clearLine(); me?.remove(); me = null; c3.me(null); fitted = '';
      let saved; try { saved = localStorage.getItem('campusfix.view'); } catch { /* default */ }
      if (flat) $$('[data-view]', box).forEach(b => { b.textContent = b.textContent.replace('3D ', ''); });
      storyStep = null;
      blocks(); card();
      show(saved === 'street' ? saved : 'satellite').then(() => { if (storyStep !== null && box && ready()) { const s = storyStep; storyStep = null; story(s); } });
    },
    set(options) { opts = { ...options }; base = { ...options }; refresh(); },
    /* Leaving a page: stop following the person and drop full screen. */
    stop() { turn++; clearLine(); stopVan(); box = null; document.body.classList.remove('map-full'); },
  };
})();
