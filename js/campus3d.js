/* KNUST in 3D: real building outlines raised on the satellite photograph or on a street map. Drag to move;
   two fingers (or the right mouse button) turn and tilt. Buildings with faults take the
   colour of their status. Loaded only when a map is first opened. */
'use strict';

const c3 = (() => {
  const LIB = 'https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.6.0/maplibre-gl.min';
  const el = document.createElement('div'), host = document.createElement('div'), over = document.createElement('div');
  el.className = 'geo three'; host.className = 'host3'; over.className = 'over3'; el.append(host, over);
  const names = Object.keys(PLACES), kx = 111320 * Math.cos(CENTRE.lat * Math.PI / 180), ky = 110574;
  const local = p => [(p.lng - CENTRE.lng) * kx, (p.lat - CENTRE.lat) * ky];
  const SUN = [-.55, .35, .76];
  let map = null, loading = null, hands = {}, opts = {}, tops = {}, pins = [], meAt = null, hotName = '', gl3 = null, born = 0, solve = null, walker = null, dragging = false;

  const script = (src, integrity) => new Promise((ok, no) => document.head.append(Object.assign(document.createElement('script'), { src, onload: ok, onerror: no, ...(integrity && { integrity, crossOrigin: 'anonymous' }) })));
  function load() {
    return loading ??= (async () => {
      if (!document.createElement('canvas').getContext('webgl2')) throw new Error('webgl');
      document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: LIB + '.css', crossOrigin: 'anonymous', integrity: 'sha384-GriUtmHM/C5kppqM+je9BCInk5YLY4k8/MEXQNSB9gE0BLi6af+iFZlypsIX+LE6' }));
      await Promise.all([typeof BUILDINGS3D === 'undefined' && script('js/knust3d.js'), // may be here already from a try that failed
         script(LIB + '.js', 'sha384-/fkW0eF+JadmqTh/3DP/LoBDPsacir3SNbnZ8aD7sozuTkUVhgCNHPSBfJura3aL')]);
      await build();
    })().catch(e => { loading = null; throw e; });
  }

  /* ---------- Shapes ---------- */
  const STRIDE = 14; // position 3, normal 3, colour 3, along + wall length + height 3, building, delay
  function mesh() {
    const v = [], shade = [];
    BUILDINGS3D.forEach(([h, roof, name, rings, tris], id) => {
      const col = ROOFS[roof].map(c => c / 255), delay = (id * 7919 % 100) / 100;
      const put = (p, n, c, u = 0, len = 0) => v.push(p[0], p[1], p[2], ...n, ...c, u, len, h, id, delay);
      const face = (a, b, c, k) => {
        const p = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        let n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]; const l = Math.hypot(...n) || 1;
        n = n.map(x => x / l); if (n[2] < 0) n = n.map(x => -x);
        put(a, n, k); put(b, n, k); put(c, n, k);
      };
      const plaster = [[.95, .91, .82], [.93, .87, .76], [.96, .94, .89], [.90, .84, .74]][id % 4];
      const pts = [];
      for (const r of rings) for (let i = 0; i < r.length; i += 2) pts.push([r[i] / 10, r[i + 1] / 10]);
      let start = 0;
      for (const r of rings) {
        const n = r.length / 2;
        for (let i = 0; i < n; i++) {
          const a = pts[start + i], b = pts[start + (i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || .01, nr = [(b[1] - a[1]) / len, (a[0] - b[0]) / len, 0];
          const A = [...a, 0], B = [...b, 0], C = [...b, h], D = [...a, h];
          put(A, nr, plaster, 0, len); put(B, nr, plaster, len, len); put(C, nr, plaster, len, len); put(A, nr, plaster, 0, len); put(C, nr, plaster, len, len); put(D, nr, plaster, 0, len);
          const s = [-SUN[0] / SUN[2] * h * .8, -SUN[1] / SUN[2] * h * .8];
          shade.push(...a, ...b, b[0] + s[0], b[1] + s[1], ...a, b[0] + s[0], b[1] + s[1], a[0] + s[0], a[1] + s[1]);
        }
        start += n;
      }
      const s = [-SUN[0] / SUN[2] * h * .8, -SUN[1] / SUN[2] * h * .8];
      for (const t of tris) shade.push(pts[t][0] + s[0], pts[t][1] + s[1]);
      /* Four-sided buildings get a hipped roof with eaves; other shapes a flat one with a parapet. */
      if (rings.length === 1 && pts.length === 4 && h < 24) {
        let q = pts; const L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (L(q[0], q[1]) + L(q[2], q[3]) < L(q[1], q[2]) + L(q[3], q[0])) q = [q[1], q[2], q[3], q[0]];
        const m = [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4];
        const wide = (L(q[1], q[2]) + L(q[3], q[0])) / 2, long = (L(q[0], q[1]) + L(q[2], q[3])) / 2, rise = Math.min(wide * .22, 4);
        const e = q.map(p => { const d = L(p, m) || 1; return [p[0] + (p[0] - m[0]) / d * .8, p[1] + (p[1] - m[1]) / d * .8, h - .05]; });
        const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], w = mid(q[3], q[0]), x = mid(q[1], q[2]), k = Math.min(.48, wide / 2 / long);
        const r0 = [w[0] + (x[0] - w[0]) * k, w[1] + (x[1] - w[1]) * k, h + rise], r1 = [x[0] + (w[0] - x[0]) * k, x[1] + (w[1] - x[1]) * k, h + rise];
        face(e[0], e[1], r1, col); face(e[0], r1, r0, col); face(e[2], e[3], r0, col); face(e[2], r0, r1, col); face(e[1], e[2], r1, col); face(e[3], e[0], r0, col);
      } else {
        for (let i = 0; i < tris.length; i += 3) face(...[0, 1, 2].map(j => [...pts[tris[i + j]], h]), col);
        const rim = col.map(c => Math.min(1, c * 1.15));
        start = 0;
        for (const r of rings) { const n = r.length / 2; for (let i = 0; i < n; i++) { const a = pts[start + i], b = pts[start + (i + 1) % n], nr = (() => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, (a[0] - b[0]) / l, 0]; })();
          for (const p of [[...a, h], [...b, h], [...b, h + .7], [...a, h], [...b, h + .7], [...a, h + .7]]) put(p, nr, rim); } start += n; }
      }
      if (name >= 0) { const n = names[name], old = tops[n]; if (!old || h > old[2]) tops[n] = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length, h + (h < 24 ? 3 : 1)]; }
    });
    for (const n of names) tops[n] ??= [...local(PLACES[n]), 4];
    return [new Float32Array(v), new Float32Array(shade)];
  }

  const VS = `#version 300 es
    in vec3 p; in vec3 n; in vec3 c; in vec3 w; in vec2 b; in float s;
    uniform mat4 m; uniform float t; out vec3 vn, vc, vw; out float vz, vs;
    void main() { float g = clamp((t * 1.7 - b.y * .7), 0., 1.); g = 1. - pow(1. - g, 3.); vn = n; vc = c; vw = w; vz = p.z; vs = s; gl_Position = m * vec4(p.xy, p.z * g, 1.); }`;
  const FS = `#version 300 es
    precision highp float; in vec3 vn, vc, vw; in float vz, vs; out vec4 o;
    float band(float x, float a, float z) { float f = fwidth(x) * .8 + .0001; return smoothstep(a - f, a + f, x) * (1. - smoothstep(z - f, z + f, x)); }
    void main() {
      float on = step(9.5, vs), k = vs - on * 10.;
      vec3 tint = k > 2.5 ? vec3(.20, .56, .33) : k > 1.5 ? vec3(.18, .50, .75) : vec3(.93, .62, .15);
      vec3 col = vc; float has = step(.5, k);
      float sun = max(dot(normalize(vn), normalize(vec3(${SUN.join(',')}))), 0.);
      if (vw.y > 0.) {
        float floors = max(1., floor(vw.z / 3.3 + .5)), bays = max(1., floor(vw.y / 3.2 + .5));
        float y = vz / vw.z * floors, x = vw.x / vw.y * bays;
        float far = smoothstep(.25, .7, max(fwidth(x), fwidth(y)));
        float glass = band(fract(x), .24, .76) * band(fract(y), .34, .78) * step(1.6, vw.y);
        glass = mix(glass, .2, far);
        vec3 pane = mix(vec3(.30, .43, .50), vec3(1., .80, .36), on);
        col = mix(col, tint, has * .18) * (1. - .16 * (1. - far) * band(fract(y), .0, .08));
        col = mix(col, pane, glass) * (.86 + .14 * smoothstep(0., 3., vz));
        col *= .8 + .36 * sun;
        col = mix(col, pane, glass * on * .7);
      } else { col = mix(col, tint, has * .88); col = mix(col, vec3(1.), on * .12); col *= .55 + .56 * sun; }
      o = vec4(col, 1.);
    }`;
  function layer() {
    const L = { id: 'campus', type: 'custom', renderingMode: '3d', matrix: null };
    L.onAdd = (_, gl) => {
      const prog = (a, b) => { const P = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, a], [gl.FRAGMENT_SHADER, b]]) { const S = gl.createShader(t); gl.shaderSource(S, s); gl.compileShader(S); if (!gl.getShaderParameter(S, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(S)); gl.attachShader(P, S); } gl.linkProgram(P); return P; };
      const [v, sh] = mesh();
      const P = prog(VS, FS), Q = prog('#version 300 es\nin vec2 p; uniform mat4 m; void main() { gl_Position = m * vec4(p, 0., 1.); }', '#version 300 es\nprecision mediump float; uniform float a; out vec4 o; void main() { o = vec4(.02 * a, .05 * a, .03 * a, a); }');
      const buf = d => { const B = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, B); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return B; };
      const at = (pr, name, n, stride, off) => { const i = gl.getAttribLocation(pr, name); if (i < 0) return; gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, off * 4); };
      const A = gl.createVertexArray(); gl.bindVertexArray(A); buf(v);
      at(P, 'p', 3, STRIDE, 0); at(P, 'n', 3, STRIDE, 3); at(P, 'c', 3, STRIDE, 6); at(P, 'w', 3, STRIDE, 9); at(P, 'b', 2, STRIDE, 12);
      const count = v.length / STRIDE, state = new Float32Array(count), SB = buf(state); at(P, 's', 1, 1, 0);
      const A2 = gl.createVertexArray(); gl.bindVertexArray(A2); buf(sh); at(Q, 'p', 2, 2, 0); gl.bindVertexArray(null);
      const ids = new Uint16Array(count); for (let i = 0; i < count; i++) ids[i] = v[i * STRIDE + 12];
      gl3 = { gl, P, Q, A, A2, SB, state, ids, count, shade: sh.length / 2 };
      paint();
    };
    L.render = (gl, args) => {
      const mc = maplibregl.MercatorCoordinate.fromLngLat([CENTRE.lng, CENTRE.lat], 0), s = mc.meterInMercatorCoordinateUnits(), a = args.defaultProjectionData.mainMatrix, m = new Float64Array(16);
      for (let r = 0; r < 4; r++) { m[r] = a[r] * s; m[4 + r] = -a[4 + r] * s; m[8 + r] = a[8 + r] * s; m[12 + r] = a[r] * mc.x + a[4 + r] * mc.y + a[12 + r]; }
      L.matrix = m;
      solve = m;
      const M = new Float32Array(m), t = calm.matches ? 1 : Math.min(1, (performance.now() - born) / 1400), g = gl3;
      gl.disable(gl.CULL_FACE);
      gl.useProgram(g.Q); gl.bindVertexArray(g.A2); gl.uniformMatrix4fv(gl.getUniformLocation(g.Q, 'm'), false, M); gl.uniform1f(gl.getUniformLocation(g.Q, 'a'), .38 * t);
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      /* Overlapping shadows must not get darker, so each pixel is shaded once. */
      gl.enable(gl.STENCIL_TEST); gl.stencilMask(255); gl.clearStencil(0); gl.clear(gl.STENCIL_BUFFER_BIT); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
      gl.drawArrays(gl.TRIANGLES, 0, g.shade);
      gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND);
      gl.useProgram(g.P); gl.bindVertexArray(g.A); gl.uniformMatrix4fv(gl.getUniformLocation(g.P, 'm'), false, M); gl.uniform1f(gl.getUniformLocation(g.P, 't'), t);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      gl.drawArrays(gl.TRIANGLES, 0, g.count);
      gl.bindVertexArray(null);
      place(m);
      if (t < 1) map.triggerRepaint();
    };
    return L;
  }
  /* Give each building its status (1 waiting, 2 being fixed, 3 fixed); +10 lights the windows. */
  function paint() {
    if (!gl3) return;
    const byName = names.map(n => { const c = opts.counts?.[n]; return (c?.pending ? 1 : c?.progress ? 2 : c?.resolved ? 3 : 0) + (n === opts.selected || n === hotName ? 10 : 0); });
    const each = BUILDINGS3D.map(b => b[2] < 0 ? 0 : byName[b[2]]), { gl, state, ids, SB } = gl3;
    for (let i = 0; i < state.length; i++) state[i] = each[ids[i]];
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, SB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, state);
    map?.triggerRepaint();
  }

  /* The campus position under a point on the screen, h metres above the ground. */
  function under(px, py, h = 0) {
    const m = solve, X = px / host.clientWidth * 2 - 1, Y = 1 - py / host.clientHeight * 2;
    const a = m[0] - X * m[3], b = m[4] - X * m[7], c = -((m[8] - X * m[11]) * h + m[12] - X * m[15]);
    const d = m[1] - Y * m[3], e = m[5] - Y * m[7], f = -((m[9] - Y * m[11]) * h + m[13] - Y * m[15]), k = a * e - b * d;
    return { lng: CENTRE.lng + (c * e - b * f) / k / kx, lat: CENTRE.lat + (a * f - c * d) / k / ky };
  }

  /* ---------- Map ---------- */
  /* Street ground, drawn from OpenStreetMap data. Hidden until it is chosen. */
  const road = (id, kinds, colour, wide, extra) => ({ id: 'st-' + id, type: 'line', source: 'streets', 'source-layer': 'transportation', filter: ['match', ['get', 'class'], kinds, true, false],
    layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': colour, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13, wide / 9, 19, wide], ...extra } });
  const area = (id, src, colour, filter) => ({ id: 'st-' + id, type: 'fill', source: 'streets', 'source-layer': src, ...(filter && { filter }), layout: { visibility: 'none' }, paint: { 'fill-color': colour } });
  const BIG = ['motorway', 'trunk', 'primary'], MID = ['secondary', 'tertiary'], SMALL = ['minor', 'service'], FOOT = ['path', 'pedestrian', 'track'];
  const STREETS = [
    { id: 'st-land', type: 'background', layout: { visibility: 'none' }, paint: { 'background-color': '#EEF0E8' } },
    area('green', 'landcover', '#CFE3BF'), area('park', 'park', '#CFE3BF'), area('pitch', 'landuse', '#B9D8A8', ['match', ['get', 'class'], ['pitch', 'stadium', 'playground'], true, false]), area('water', 'water', '#A9CFE4'),
    { ...road('stream', ['stream', 'river', 'canal', 'drain'], '#A9CFE4', 8), 'source-layer': 'waterway' },
    road('small-case', SMALL, '#BFC5BA', 30), road('mid-case', MID, '#C9A968', 46), road('big-case', BIG, '#C98B45', 58),
    road('foot', FOOT, '#A98F6A', 7, { 'line-dasharray': [2, 1.5] }), road('small', SMALL, '#FFFFFF', 24), road('mid', MID, '#FFE9B0', 38), road('big', BIG, '#FFCB80', 50),
  ];
  const NAMES = { id: 'st-names', type: 'symbol', source: 'streets', 'source-layer': 'transportation_name', minzoom: 14, layout: { visibility: 'none', 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Bold'], 'text-size': 13 }, paint: { 'text-color': '#2F3A33', 'text-halo-color': '#fff', 'text-halo-width': 2 } };
  function build() {
    const line = c => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } });
    const ring = BOUNDARY.map(([a, b]) => [b, a]), far = [[-1.9, 6.4], [-1.9, 7], [-1.2, 7], [-1.2, 6.4], [-1.9, 6.4]];
    const back = ([x, y]) => [CENTRE.lng + x / 10 / kx, CENTRE.lat + y / 10 / ky];
    const picks = { type: 'FeatureCollection', features: BUILDINGS3D.map(([h, , name, rings], i) => { const q = []; for (let j = 0; j < rings[0].length; j += 2) q.push(back(rings[0].slice(j, j + 2))); q.push(q[0]); return { type: 'Feature', id: i, properties: { h: h + 2, name }, geometry: { type: 'Polygon', coordinates: [q] } }; }) };
    map = new maplibregl.Map({
      container: host, center: [CENTRE.lng, CENTRE.lat], zoom: 14.8, pitch: 58, bearing: -28, minZoom: 13, maxZoom: 19.5, maxPitch: 72, scrollZoom: false, attributionControl: false,
      maxBounds: [[-1.612, 6.645], [-1.515, 6.712]], canvasContextAttributes: { antialias: true },
      style: { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sources: {
        streets: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, OpenMapTiles, OpenFreeMap' },
        photo: { type: 'raster', tileSize: 256, maxzoom: 19, tiles: [ESRI('World_Imagery')], attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics. Buildings &copy; OpenStreetMap, OpenFreeMap' },
        out: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [far, ring] } } },
        edge: { type: 'geojson', data: line(ring) }, route: { type: 'geojson', data: line([]) }, picks: { type: 'geojson', data: picks },
      }, layers: [
        { id: 'ground', type: 'background', paint: { 'background-color': '#8DA07E' } },
        { id: 'photo', type: 'raster', source: 'photo', paint: { 'raster-saturation': .12, 'raster-brightness-min': .06 } },
        ...STREETS,
        { id: 'out', type: 'fill', source: 'out', paint: { 'fill-color': '#10201a', 'fill-opacity': .5 } },
        { id: 'edge', type: 'line', source: 'edge', paint: { 'line-color': '#FFC83D', 'line-width': 3 } },
        { id: 'route-case', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 10 } },
        { id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2A6FDB', 'line-width': 6 } },
        NAMES,
        { id: 'picks', type: 'fill-extrusion', source: 'picks', paint: { 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-opacity': 0 } },
      ] },
    });
    map.addControl(new maplibregl.AttributionControl({ compact: false }), 'bottom-right');
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-left');
    map.addControl({ onAdd() { const d = document.createElement('div'); d.className = 'maplibregl-ctrl maplibregl-ctrl-group'; d.innerHTML = `<button type="button" class="turn" aria-label="Turn the view">${SVG('<path d="M20 12a8 8 0 1 1-2.500-5.800M20 3v4.500h-4.500"/>')}</button>`; d.firstChild.onclick = () => map.easeTo({ bearing: map.getBearing() + 45, duration: calm.matches ? 0 : 700 }); return d; }, onRemove() {} }, 'bottom-left');
    map.getCanvas().setAttribute('aria-label', '3D map of KNUST. Arrow keys move, Shift and arrow keys turn and tilt.');
    map.on('click', e => {
      map.scrollZoom.enable();
      const r = matchMedia('(pointer: coarse)').matches ? 12 : 2, { x, y } = e.point;
      const hit = map.queryRenderedFeatures([x, y], { layers: ['picks'] })[0], near = map.queryRenderedFeatures([[x - r, y - r], [x + r, y + r]], { layers: ['picks'] }).find(f => f.properties.name >= 0);
      if (hands.pin) return hands.pin(under(x, y, hit ? hit.properties.h - 2 : 0));
      const f = hit?.properties.name >= 0 ? hit : near;
      if (f) return hands.choose?.(names[f.properties.name]);
      if (hit) return hands.say?.('That building has no name on the map yet.');
      /* Open ground, such as a courtyard: take the named place it belongs to, if one is close. */
      const [gx, gy] = local(e.lngLat), far = n => { const [px, py] = local(PLACES[n]); return Math.hypot(px - gx, py - gy); };
      const best = names.reduce((a, b) => far(b) < far(a) ? b : a);
      if (far(best) < 40) hands.choose?.(best);
    });
    let wait = 0;
    map.on('mousemove', e => { if (wait || map.isMoving()) return; wait = requestAnimationFrame(() => { wait = 0; const f = map.queryRenderedFeatures(e.point, { layers: ['picks'] })[0]; hot(f?.properties.name >= 0 ? names[f.properties.name] : '', true); }); });
    map.on('mouseout', () => hot('', true));
    map.on('zoom', () => over.classList.toggle('close', map.getZoom() >= 17));
    map.getCanvas().addEventListener('keydown', e => { if (e.key === 'Enter' && hands.pin) { e.preventDefault(); const c = map.getCenter(); hands.pin({ lat: c.lat, lng: c.lng }); } });
    return new Promise((ok, no) => {
      const late = setTimeout(() => no(new Error('slow')), 20000);
      map.once('style.load', () => { try { born = performance.now(); map.addLayer(layer()); clearTimeout(late); ok(); } catch (e) { clearTimeout(late); no(e); } });
    });
  }

  /* ---------- Pins, kept above their roofs ---------- */
  function place(m) {
    const W = host.clientWidth, H = host.clientHeight;
    for (const { node, at: [x, y, z] } of pins) {
      const w = m[3] * x + m[7] * y + m[11] * z + m[15], sx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * .5 + .5) * W, sy = (.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * .5) * H;
      const show = w > 0 && sx > -60 && sx < W + 60 && sy > -20 && sy < H + 70;
      node.style.visibility = show ? '' : 'hidden';
      if (show) { node.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`; node.style.zIndex = node.dataset.up || Math.round(sy); }
    }
  }
  /* The pin for the exact spot can be dragged; the buttons and map clicks do the same without dragging. */
  function dragSpot(node) {
    node.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); node.setPointerCapture(e.pointerId); dragging = true; node.classList.add('held');
      const item = pins.find(p => p.node === node), box = host.getBoundingClientRect(), tip = item.at, b0 = { x: e.clientX, y: e.clientY };
      const m = solve, w = m[3] * tip[0] + m[7] * tip[1] + m[15], from = [((m[0] * tip[0] + m[4] * tip[1] + m[12]) / w * .5 + .5) * box.width, (.5 - (m[1] * tip[0] + m[5] * tip[1] + m[13]) / w * .5) * box.height];
      let at = null;
      const move = v => { at = under(from[0] + v.clientX - b0.x, from[1] + v.clientY - b0.y); item.at = [...local(at), 0]; map.triggerRepaint(); };
      const end = v => { node.removeEventListener('pointermove', move); node.removeEventListener('pointerup', end); node.removeEventListener('pointercancel', end); dragging = false; node.classList.remove('held'); at && v.type === 'pointerup' ? hands.pin?.(at) : drawPins(); };
      node.addEventListener('pointermove', move); node.addEventListener('pointerup', end); node.addEventListener('pointercancel', end);
    });
  }
  const pinHtml = n => { const c = opts.counts?.[n], k = c?.pending ? 'pending' : c?.progress ? 'progress' : c?.resolved ? 'resolved' : 'none', o = (c?.pending || 0) + (c?.progress || 0); return [`<span class="gpin ${k} ${n === opts.selected ? 'on' : ''}" data-g="${esc(n)}"><b>${o || (k === 'resolved' ? '✓' : '')}</b></span><span class="gname">${esc(opts.tip && n === opts.selected ? opts.tip : n)}</span>`, `${n}: ${o ? plural(o, 'open fault') : 'no open faults'}`]; };
  function add(cls, html, at, label, onclick, up) {
    const node = document.createElement(onclick ? 'button' : 'div');
    if (onclick) { node.type = 'button'; node.setAttribute('aria-label', label); node.onclick = onclick; }
    node.className = 'p3 ' + cls; node.innerHTML = html; if (up) node.dataset.up = up;
    over.append(node); pins.push({ node, at });
  }
  function drawPins() {
    if (dragging) return;
    pins = []; over.replaceChildren();
    if (opts.onSpot) for (const n of names) if (n !== opts.selected && n !== hotName) add('tag3 all', `<span class="gname">${esc(n)}</span>`, tops[n], '', null, 1);
    if (!opts.report?.pos) for (const n of names) if (opts.counts?.[n] || n === opts.selected) { const [h, l] = pinHtml(n); add('pin3', h, tops[n], l, opts.report ? null : () => hands.choose(n), n === opts.selected ? 5000 : 0); }
    for (const r of opts.reports || []) if (r.pos) add('shot3', `<span class="shot ${r.status}">${r.photo ? `<img src="${esc(r.photo.data)}" alt="">` : icon(r.category)}</span>`, [...local(r.pos), 5], `${r.title}, exact spot`, opts.report ? null : () => hands.showReport(r), 6000);
    if (opts.onSpot && opts.spot) { const img = opts.photo?.(); add('shot3 spot3', `<span class="shot spot">${img ? `<img src="${esc(img.data)}" alt="">` : icon('Other')}</span>`, [...local(opts.spot), 0], '', null, 9000); dragSpot(pins.at(-1).node); }
    if (walker) add('me3', `<span class="walker">${icon('Other')}</span>`, [...local(walker), 1], '', null, 8500);
    if (meAt) add('me3', '<span class="me"></span>', [...local(meAt), 1], '', null, 7000);
    if (hotName && !opts.counts?.[hotName] && hotName !== opts.selected) add('tag3', `<span class="gname">${esc(hotName)}</span>`, tops[hotName], '', null, 8000);
    map?.triggerRepaint();
  }
  /* own: the pointer is on the model itself, so reports beside it light up too. */
  function hot(n = '', own) {
    if (n === hotName || !gl3 || dragging) return;
    hotName = n; map.getCanvas().style.cursor = opts.onSpot ? 'crosshair' : n && !opts.report ? 'pointer' : '';
    if (own) $$('[data-loc]').forEach(r => r.classList.toggle('hot', r.dataset.loc === n));
    paint(); drawPins();
    $$('.gpin', over).forEach(p => p.classList.toggle('hot', p.dataset.g === n));
  }
  const ease = () => ({ duration: calm.matches || document.hidden ? 0 : 900 });
  const bounds = pts => pts.reduce((b, p) => b.extend([p.lng, p.lat]), new maplibregl.LngLatBounds());

  return {
    el, load, hot, get ready() { return !!gl3; }, get map() { return map; },
    draw(o, h) { opts = o; hands = h; map.getCanvas().style.cursor = o.onSpot ? 'crosshair' : ''; paint(); drawPins(); },
    /* Which ground the buildings stand on: 'satellite' or 'street'. */
    ground(kind) {
      const street = kind === 'street', show = (id, on) => map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
      show('photo', !street); show('ground', !street); [...STREETS, NAMES].forEach(l => show(l.id, street));
      map.setPaintProperty('out', 'fill-opacity', street ? .28 : .5); map.setPaintProperty('edge', 'line-color', street ? '#C27A00' : '#FFC83D');
      el.classList.toggle('street', street);
    },
    walk(p) { walker = p; if (gl3) drawPins(); },
    /* Lower tilt while pinning, so walls hide less of the ground. */
    look(p, zoom) { map.easeTo({ center: [p.lng, p.lat], zoom, pitch: opts.onSpot ? 35 : 60, ...ease() }); },
    /* Frame the buildings that have faults, close enough to see their shapes. */
    all() {
      const here = Object.keys(opts.counts || {}).filter(n => PLACES[n]), list = here.length ? here : names, view = { pitch: 54, bearing: 24 };
      const cam = map.cameraForBounds(bounds(list.map(n => PLACES[n])), { padding: 20, bearing: view.bearing });
      /* Start close, then step back until every pin is in view. */
      const W = host.clientWidth, H = host.clientHeight;
      for (let zoom = Math.min(17, cam.zoom + 1); ; zoom -= .15) {
        map.jumpTo({ ...view, center: cam.center, zoom });
        if (zoom < 13.3 || list.every(n => { const p = map.project([PLACES[n].lng, PLACES[n].lat]); return p.x > 26 && p.x < W - 26 && p.y > 62 && p.y < H - 24; })) break;
      }
    },
    me(p) { meAt = p; if (gl3) drawPins(); },
    line(pts) {
      if (!gl3) return;
      map.getSource('route').setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: (pts || []).map(([a, b]) => [b, a]) } });
      if (pts) map.fitBounds(bounds(pts.map(([lat, lng]) => ({ lat, lng }))), { padding: 50, pitch: 50, bearing: map.getBearing(), maxZoom: 18, ...ease() });
    },
    resize() { map?.resize(); },
  };
})();
