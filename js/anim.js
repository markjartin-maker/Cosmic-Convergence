// Table animations. Everyone in the match sees them, because they come
// from the shared match state (the "fx" list), and each player's browser
// plays them. Speed: full, fast or off (each player chooses in Tools), and
// a screen shake on big hits that can be turned off.
window.Anim = (() => {
  const KEY = 'g2-anim-speed';
  let speed = 'full';
  try { speed = localStorage.getItem(KEY) || 'full'; } catch (e) { /* private mode */ }
  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // body.anim-off lets the stylesheet stop every looping animation too.
  const markBody = () => { if (document.body) document.body.classList.toggle('anim-off', speed === 'off'); };
  const setSpeed = s => { speed = s; try { localStorage.setItem(KEY, s); } catch (e) { /* ignore */ } markBody(); };
  if (document.body) markBody(); else document.addEventListener('DOMContentLoaded', markBody);
  const getSpeed = () => speed;
  const k = () => (speed === 'fast' ? 0.5 : 1);
  const off = () => speed === 'off';

  const SHAKE_KEY = 'g2-shake';
  let shakeOn = true;
  try { shakeOn = localStorage.getItem(SHAKE_KEY) !== 'off'; } catch (e) { /* private mode */ }
  const setShake = on => { shakeOn = !!on; try { localStorage.setItem(SHAKE_KEY, on ? 'on' : 'off'); } catch (e) { /* ignore */ } };
  const getShake = () => shakeOn;
  function shake(strength = 1) {
    if (!shakeOn || off() || reduced()) return;
    const el = document.querySelector('.table-main') || document.body;
    const a = 6 * strength;
    el.animate([{ translate: '0 0' }, { translate: `${a}px ${-a * 0.6}px` }, { translate: `${-a}px ${a * 0.5}px` },
      { translate: `${a * 0.6}px ${a * 0.4}px` }, { translate: `${-a * 0.4}px ${-a * 0.3}px` }, { translate: '0 0' }], { duration: 420, easing: 'ease-out' });
  }
  // How big an effect is: small (1–3), medium (4–9) or big (10 or more).
  const tierOf = power => (power >= 10 ? 'big' : power >= 4 ? 'medium' : 'small');

  let layer = null;
  function svgLayer() {
    if (layer && document.body.contains(layer)) return layer;
    layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    layer.setAttribute('class', 'fx-layer');
    layer.setAttribute('aria-hidden', 'true');
    document.body.append(layer);
    return layer;
  }
  const centre = el => { const r = el.getBoundingClientRect(); return { brassShatter, orbitLine, x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const NS = 'http://www.w3.org/2000/svg';
  const make = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, v); return e; };
  function starPoints(r) {
    const pts = [];
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.42 : r; pts.push((Math.cos(a) * rr).toFixed(2) + ',' + (Math.sin(a) * rr).toFixed(2)); }
    return pts.join(' ');
  }
  function flash(el, cls) {
    if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), 900 * k());
  }

  // ---------- the star ----------
  // A star flies from one element to another. opts.power is how big the
  // effect is: small effects get a thin quick star; big ones (10+) a comet
  // with a shockwave and a screen shake. opts.swerve: a Star Cannon shot
  // weaves, the target gets a lock-on reticle, then it hits.
  // The orbit line: a thin path traced behind anything that flies, drawn as
  // it goes and fading after. Everything in this game moves on orbits.
  function orbitLine(svg, a, c1, c2, b, colour) {
    const d = `M${a.x} ${a.y} C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`;
    const glow = make('path', { d, fill: 'none', stroke: colour, 'stroke-width': 5, opacity: 0.12, 'stroke-linecap': 'round' });
    const line = make('path', { d, fill: 'none', stroke: colour, 'stroke-width': 1.4, opacity: 0.85, 'stroke-linecap': 'round' });
    const ticks = make('path', { d, fill: 'none', stroke: '#f2e9d0', 'stroke-width': 1, opacity: 0.5, 'stroke-dasharray': '1 11' });
    svg.append(glow, line, ticks);
    const len = line.getTotalLength ? line.getTotalLength() : 600;
    for (const el of [glow, line, ticks]) { el.style.strokeDasharray = el === ticks ? '1 11' : `${len} ${len}`; if (el !== ticks) el.style.strokeDashoffset = String(len); }
    ticks.style.opacity = '0';
    return {
      reveal: t => { const off = String(len * (1 - t)); line.style.strokeDashoffset = off; glow.style.strokeDashoffset = off; ticks.style.opacity = String(0.5 * t); },
      fade: () => { for (const el of [glow, line, ticks]) el.animate([{ opacity: el.getAttribute('opacity') }, { opacity: 0 }], { duration: 900 * k(), easing: 'ease-out', fill: 'forwards' }).onfinish = () => el.remove(); },
    };
  }
  // Big hits: a brass ring with ticks appears at the impact, then cracks
  // into arcs that spin away.
  function brassShatter(p, size = 90) {
    if (off() || reduced()) return;
    const svg = svgLayer(), R = size * 0.55, n = 8;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2 + 0.06, a1 = ((i + 1) / n) * Math.PI * 2 - 0.06;
      const arc = make('path', { d: `M${p.x + Math.cos(a0) * R} ${p.y + Math.sin(a0) * R} A${R} ${R} 0 0 1 ${p.x + Math.cos(a1) * R} ${p.y + Math.sin(a1) * R}`,
        fill: 'none', stroke: '#d8b25a', 'stroke-width': 4, 'stroke-linecap': 'butt' });
      svg.append(arc);
      const mid = (a0 + a1) / 2, fly = size * (0.7 + Math.random() * 0.6), spin = (Math.random() - 0.5) * 140;
      arc.style.transformOrigin = `${p.x + Math.cos(mid) * R}px ${p.y + Math.sin(mid) * R}px`;
      arc.animate([
        { transform: 'scale(.4)', opacity: 0 },
        { transform: 'scale(1)', opacity: 1, offset: 0.18 },
        { transform: 'scale(1)', opacity: 1, offset: 0.32 },
        { transform: `translate(${Math.cos(mid) * fly}px, ${Math.sin(mid) * fly}px) rotate(${spin}deg)`, opacity: 0 }],
        { duration: 950 * k(), easing: 'cubic-bezier(.2,.6,.3,1)', fill: 'forwards' }).onfinish = () => arc.remove();
    }
    const ticks = make('circle', { cx: p.x, cy: p.y, r: R - 7, fill: 'none', stroke: '#f2e9d0', 'stroke-width': 5, 'stroke-dasharray': '1.5 9', opacity: 0.8 });
    svg.append(ticks);
    ticks.animate([{ opacity: 0, transform: 'rotate(0deg)' }, { opacity: 0.8, offset: 0.2 }, { opacity: 0, transform: 'rotate(40deg)' }], { duration: 700 * k(), fill: 'forwards' }).onfinish = () => ticks.remove();
    ticks.style.transformOrigin = `${p.x}px ${p.y}px`;
  }
  function shoot(from, to, colour = '#dbb764', opts = {}) {
    if (!from || !to) return Promise.resolve();
    const tier = opts.big ? 'big' : tierOf(Number(opts.power) || 5);
    if (off() || reduced()) { flash(to, 'fx-hit'); return Promise.resolve(); }
    const svg = svgLayer();
    const a = centre(from), b = centre(to);
    const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 1;
    const S = { small: { r: 7, glow: 10, spark: 34, sparkR: 1.6, ring: 40 }, medium: { r: 12, glow: 16, spark: 18, sparkR: 2.4, ring: 70 }, big: { r: 18, glow: 30, spark: 8, sparkR: 3.4, ring: 130 } }[tier];
    const lift = Math.min(160, dist * 0.35) * (Math.random() < 0.5 ? 1 : -1) * (opts.swerve ? 1.4 : 1);
    const nx = -dy / dist, ny = dx / dist;
    const c1 = opts.swerve ? { x: a.x + dx * 0.3 + nx * lift * 1.6, y: a.y + dy * 0.3 + ny * lift * 1.6 } : { x: (a.x + b.x) / 2 + nx * lift, y: (a.y + b.y) / 2 + ny * lift };
    const c2 = opts.swerve ? { x: a.x + dx * 0.7 - nx * lift * 1.2, y: a.y + dy * 0.7 - ny * lift * 1.2 } : c1;
    const at = t => {
      const u = 1 - t;
      return { x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y };
    };
    const reticle = opts.swerve && !opts.noReticle ? lockOn(b, colour) : null;
    const orbit = orbitLine(svg, a, c1, c2, b, colour);
    const tail = tier === 'big' ? make('path', { fill: 'none', stroke: colour, 'stroke-width': S.r * 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.55 }) : null;
    if (tail) svg.append(tail);
    const g = make('g', {});
    g.append(make('circle', { r: S.glow, fill: colour, opacity: tier === 'big' ? 0.45 : 0.35 }),
      make('polygon', { points: starPoints(S.r), fill: '#fff', stroke: colour, 'stroke-width': tier === 'small' ? 2 : 3, 'stroke-linejoin': 'round' }));
    svg.append(g);
    const dur = Math.max(tier === 'small' ? 340 : 420, Math.min(opts.swerve ? 1300 : tier === 'big' ? 1000 : 900, dist * (opts.swerve ? 1.7 : 1.1))) * k();
    const t0 = performance.now();
    let lastSpark = 0;
    const trail = [];
    return new Promise(done => {
      function frame(now) {
        const t = Math.min(1, (now - t0) / dur);
        const e = opts.swerve ? t * t * (3 - 2 * t) : t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const { x, y } = at(e);
        orbit.reveal(e);
        g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(t * 540).toFixed(0)})`);
        if (tail) {
          trail.push([x, y]); if (trail.length > 14) trail.shift();
          tail.setAttribute('d', 'M' + trail.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' L'));
        }
        if (now - lastSpark > S.spark) {
          lastSpark = now;
          const spread = tier === 'big' ? 18 : 8;
          const sp = make('circle', { cx: x + (Math.random() - 0.5) * spread, cy: y + (Math.random() - 0.5) * spread, r: S.sparkR + Math.random() * S.sparkR, fill: Math.random() < 0.5 ? colour : '#fff' });
          svg.append(sp);
          sp.animate([{ opacity: 0.9, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.2)' }], { duration: (tier === 'big' ? 760 : 520) * k(), easing: 'ease-out', fill: 'forwards' }).onfinish = () => sp.remove();
        }
        if (t < 1) { requestAnimationFrame(frame); return; }
        g.remove(); if (tail) tail.remove(); if (reticle) reticle.remove();
        orbit.fade();
        ring(b, colour, S.ring);
        if (tier === 'big') { setTimeout(() => ring(b, '#ffffff', S.ring * 1.4), 90 * k()); shockwave(b, colour); brassShatter(b, S.ring); shake(opts.swerve ? 1.6 : 1); }
        if (opts.swerve) { hitStop(); debris(b, [colour, '#ffffff', '#ff9a5c'], 16, 140); }
        flash(to, tier === 'big' ? 'fx-hit-big' : 'fx-hit');
        if (window.Sound) Sound.play(tier === 'big' ? 'hit_big' : tier === 'medium' ? 'hit' : 'hit_small');
        done();
      }
      requestAnimationFrame(frame);
    });
  }
  // A target reticle spins in and tightens: the Star Cannon locks on.
  function lockOn(p, colour) {
    const svg = svgLayer();
    const g = make('g', {});
    g.append(make('circle', { r: 30, fill: 'none', stroke: colour, 'stroke-width': 2.5, 'stroke-dasharray': '10 7' }),
      ...['M-40 0 H-24', 'M24 0 H40', 'M0 -40 V-24', 'M0 24 V40'].map(d => make('path', { d, stroke: colour, 'stroke-width': 3, 'stroke-linecap': 'round' })));
    svg.append(g);
    g.animate([{ transform: `translate(${p.x}px, ${p.y}px) scale(2) rotate(0deg)`, opacity: 0 }, { transform: `translate(${p.x}px, ${p.y}px) scale(1) rotate(180deg)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${p.x}px, ${p.y}px) scale(.8) rotate(270deg)`, opacity: 1 }], { duration: 900 * k(), easing: 'ease-out', fill: 'forwards' });
    return g;
  }
  // ---------- Star Cannon cinematics ----------
  // Letterbox bars and a vignette while a volley fires, and a slight zoom.
  let cine = null;
  function cinema(on) {
    if (off() || reduced()) return;
    if (on) {
      if (!cine) { cine = document.createElement('div'); cine.className = 'fx-cine'; cine.innerHTML = '<div class="vig"></div>'; document.body.append(cine); }
      requestAnimationFrame(() => cine && cine.classList.add('on'));
      const st = document.querySelector('.stage3d'); if (st) st.classList.add('cine-zoom');
    } else if (cine) {
      const c = cine; cine = null;
      c.classList.remove('on');
      const st = document.querySelector('.stage3d'); if (st) st.classList.remove('cine-zoom');
      setTimeout(() => c.remove(), 500);
    }
  }
  // A railgun tracer: a straight, bright line that flashes from the muzzle.
  function tracer(fromEl, toEl, colour = '#b7e8f3') {
    if (!fromEl || !toEl || off() || reduced()) return;
    const a = centre(fromEl), b = centre(toEl), svg = svgLayer();
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const ex = a.x + (b.x - a.x) * Math.min(1, 220 / (len || 1)), ey = a.y + (b.y - a.y) * Math.min(1, 220 / (len || 1));
    const core = make('line', { x1: a.x, y1: a.y, x2: ex, y2: ey, stroke: '#ffffff', 'stroke-width': 3, 'stroke-linecap': 'round' });
    const glow = make('line', { x1: a.x, y1: a.y, x2: ex, y2: ey, stroke: colour, 'stroke-width': 12, 'stroke-linecap': 'round', opacity: 0.5 });
    svg.append(glow, core);
    for (const l of [glow, core]) l.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260 * k(), easing: 'ease-out', fill: 'forwards' }).onfinish = () => l.remove();
    ring(a, '#ffffff', 46);
  }
  // A white flash for a split second on a heavy impact.
  function hitStop() {
    if (off() || reduced()) return;
    const f = document.createElement('div');
    f.className = 'fx-hitstop';
    document.body.append(f);
    setTimeout(() => f.remove(), 260);
  }
  function lockOnAt(el, colour = '#dbb764') { if (!el || off() || reduced()) return null; const g = lockOn(centre(el), colour); setTimeout(() => g.remove(), 1500 * k()); return g; }

  // A wide ring of light that rolls outward on big impacts.
  function shockwave(p, colour) {
    const r = make('circle', { cx: p.x, cy: p.y, r: 10, fill: colour, opacity: 0.25 });
    svgLayer().append(r);
    r.animate([{ r: 10, opacity: 0.5 }, { r: 220, opacity: 0 }], { duration: 700 * k(), easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' }).onfinish = () => r.remove();
  }
  function ring(p, colour, size = 70) {
    const svg = svgLayer();
    const r = make('circle', { cx: p.x, cy: p.y, r: 6, fill: 'none', stroke: colour, 'stroke-width': 4 });
    svg.append(r);
    r.animate([{ r: 6, opacity: 1, strokeWidth: 6 }, { r: size, opacity: 0, strokeWidth: 1 }], { duration: 650 * k(), easing: 'ease-out', fill: 'forwards' }).onfinish = () => r.remove();
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2, d = size * (0.6 + Math.random() * 0.5);
      const s = make('polygon', { points: starPoints(4), fill: i % 2 ? '#fff' : colour, transform: `translate(${p.x} ${p.y})` });
      svg.append(s);
      s.animate([{ transform: `translate(${p.x}px, ${p.y}px) scale(1)`, opacity: 1 }, { transform: `translate(${p.x + Math.cos(ang) * d}px, ${p.y + Math.sin(ang) * d}px) scale(0.3)`, opacity: 0 }],
        { duration: 700 * k(), easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }).onfinish = () => s.remove();
    }
  }

  // A number that floats up from an element ("-5"). Bigger numbers are bigger.
  function num(el, text, colour = '#ff7f6b') {
    if (!el || off()) return;
    const p = centre(el);
    const d = document.createElement('div');
    const n = Math.abs(parseInt(String(text).replace(/[^\d-]/g, ''), 10)) || 0;
    d.className = 'fx-num' + (n >= 10 ? ' big' : '');
    d.textContent = text;
    d.style.left = p.x + 'px'; d.style.top = p.y + 'px'; d.style.color = colour;
    document.body.append(d);
    d.animate([{ transform: 'translate(-50%, -50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%, -90%) scale(1.15)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%, -220%) scale(1)', opacity: 0 }],
      { duration: (reduced() ? 900 : 1300) * k(), easing: 'ease-out', fill: 'forwards' }).onfinish = () => d.remove();
  }

  // A shield bubble flashes (used when an attack is cancelled or parried completely).
  function block(el) {
    if (!el) return;
    if (off() || reduced()) { num(el, 'Blocked', '#79c5d6'); return; }
    const p = centre(el), svg = svgLayer();
    const bubble = make('circle', { cx: p.x, cy: p.y, r: 46, fill: 'rgba(121, 197, 214, .18)', stroke: '#79c5d6', 'stroke-width': 3 });
    svg.append(bubble);
    bubble.animate([{ opacity: 0, r: 30 }, { opacity: 1, r: 52, offset: 0.35 }, { opacity: 0, r: 80 }], { duration: 900 * k(), easing: 'ease-out', fill: 'forwards' }).onfinish = () => bubble.remove();
    ring(p, '#79c5d6', 90);
    num(el, 'Blocked!', '#79c5d6');
  }

  // A full shield blocks: crystals in the Pilot's colours burst up all over
  // that player's side of the table, shine, then shatter outward.
  function crystals(areaEl, pilotEl, colours = ['#79c5d6', '#88a8f2']) {
    if (!areaEl) return;
    if (window.Sound) Sound.play('block');
    if (off() || reduced()) { num(pilotEl || areaEl, 'Blocked!', '#79c5d6'); return; }
    const svg = svgLayer();
    const r = areaEl.getBoundingClientRect();
    const hub = centre(pilotEl || areaEl);
    const n = Math.round(Math.min(44, Math.max(18, (r.width * r.height) / 5000)));
    const wall = make('rect', { x: r.left, y: r.top, width: r.width, height: r.height, rx: 18, fill: colours[0], opacity: 0 });
    svg.append(wall);
    wall.animate([{ opacity: 0 }, { opacity: 0.22, offset: 0.4 }, { opacity: 0 }], { duration: 1300 * k(), fill: 'forwards' }).onfinish = () => wall.remove();
    for (let i = 0; i < n; i++) {
      const x = r.left + 12 + Math.random() * (r.width - 24), y = r.top + 10 + Math.random() * (r.height - 20);
      const h2 = 14 + Math.random() * 22, w = h2 * (0.32 + Math.random() * 0.2);
      const col = colours[i % colours.length];
      const g = make('g', {});
      const tilt = (Math.random() - 0.5) * 50;
      g.append(make('polygon', { points: `0,${-h2} ${w},0 0,${h2 * 0.55} ${-w},0`, fill: col, stroke: '#fff', 'stroke-width': 1.2, opacity: 0.95 }),
        make('polygon', { points: `0,${-h2} ${w},0 0,0`, fill: '#fff', opacity: 0.45 }));
      svg.append(g);
      g.animate([
        { transform: `translate(${x}px, ${y + 40}px) rotate(${tilt}deg) scale(0)`, opacity: 0 },
        { transform: `translate(${x}px, ${y}px) rotate(${tilt}deg) scale(1.15)`, opacity: 1, offset: 0.25 },
        { transform: `translate(${x}px, ${y}px) rotate(${tilt}deg) scale(1)`, opacity: 1, filter: 'brightness(1.9)', offset: 0.55 },
        { transform: `translate(${x + (x - hub.x) * 0.5}px, ${y + (y - hub.y) * 0.5 - 30}px) rotate(${tilt * 4}deg) scale(.4)`, opacity: 0 },
      ], { duration: 1500 * k(), delay: Math.random() * 260 * k(), easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' }).onfinish = () => g.remove();
    }
    setTimeout(() => { ring(hub, colours[0], 110); ring(hub, colours[1] || '#fff', 150); }, 650 * k());
    num(pilotEl || areaEl, 'Blocked!', '#79c5d6');
  }

  function burst(el, colour = '#dbb764') { if (el && !off() && !reduced()) ring(centre(el), colour, 50); }

  // Bits that fly out and fall: shattered cards, explosions.
  function debris(p, colours, n = 16, reach = 120, box = null) {
    const svg = svgLayer();
    for (let i = 0; i < n; i++) {
      const sx = box ? box.left + Math.random() * box.width : p.x, sy = box ? box.top + Math.random() * box.height : p.y;
      const ang = (box ? Math.atan2(sy - p.y, sx - p.x) : (i / n) * Math.PI * 2) + (Math.random() - 0.5) * 0.8;
      const d = reach * (0.35 + Math.random() * 0.65);
      const size = 4 + Math.random() * 9;
      const tri = make('polygon', { points: `0,${-size} ${size * 0.8},${size * 0.6} ${-size * 0.7},${size * 0.4}`, fill: colours[i % colours.length], stroke: 'rgba(255,255,255,.6)', 'stroke-width': 0.8 });
      svg.append(tri);
      const ex = sx + Math.cos(ang) * d, ey = sy + Math.sin(ang) * d;
      tri.animate([{ transform: `translate(${sx}px, ${sy}px) rotate(0deg)`, opacity: 1 },
        { transform: `translate(${ex}px, ${ey - 20}px) rotate(${(Math.random() - 0.5) * 540}deg)`, opacity: 0.9, offset: 0.6 },
        { transform: `translate(${ex}px, ${ey + 40}px) rotate(${(Math.random() - 0.5) * 720}deg)`, opacity: 0 }],
        { duration: (700 + Math.random() * 400) * k(), easing: 'cubic-bezier(.15,.6,.4,1)', fill: 'forwards' }).onfinish = () => tri.remove();
    }
  }
  // A Pilot goes down: a big explosion with debris.
  function down(el) {
    flash(el, 'fx-down');
    if (window.Sound) Sound.play('pilot_down');
    if (!el || off() || reduced()) return;
    const p = centre(el);
    ring(p, '#ff7f6b', 120); shockwave(p, '#ff7f6b');
    setTimeout(() => { ring(p, '#dbb764', 170); shockwave(p, '#dbb764'); }, 160 * k());
    setTimeout(() => ring(p, '#ffffff', 220), 320 * k());
    debris(p, ['#ff7f6b', '#dbb764', '#ffffff'], 26, 260);
    shake(1.8);
  }
  // A defeated card shatters where it was (rect: its last place on screen).
  function shatter(rect, colour = '#ff7f6b') {
    if (window.Sound) Sound.play('defeat');
    if (!rect || off() || reduced()) return;
    const p = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const ghost = make('rect', { x: rect.left, y: rect.top, width: rect.width, height: rect.height, rx: 6, fill: colour, opacity: 0.5 });
    svgLayer().append(ghost);
    ghost.animate([{ opacity: 0.6 }, { opacity: 0 }], { duration: 300 * k(), fill: 'forwards' }).onfinish = () => ghost.remove();
    debris(p, [colour, '#ffffff', colour], 18, 90, rect);
  }
  // A Fading card dissolves into rising motes.
  function dissolve(rect, colour = '#ccd9f9') {
    if (!rect || off() || reduced()) return;
    const svg = svgLayer();
    for (let i = 0; i < 22; i++) {
      const x = rect.left + Math.random() * rect.width, y = rect.top + Math.random() * rect.height;
      const c = make('circle', { cx: 0, cy: 0, r: 1.5 + Math.random() * 2.5, fill: i % 3 ? colour : '#fff' });
      svg.append(c);
      c.animate([{ transform: `translate(${x}px, ${y}px)`, opacity: 0.9 }, { transform: `translate(${x + (Math.random() - 0.5) * 30}px, ${y - 50 - Math.random() * 50}px)`, opacity: 0 }],
        { duration: (900 + Math.random() * 600) * k(), delay: Math.random() * 200, easing: 'ease-out', fill: 'both' }).onfinish = () => c.remove();
    }
  }
  // A unit lunges toward its target and back. It may sit in a rotated,
  // tilted seat, so the screen direction is turned into the seat's own.
  function lunge(el, toEl) {
    if (!el || !toEl || off() || reduced()) return;
    const a = centre(el), b = centre(toEl);
    let dx = (b.x - a.x) * 0.28, dy = (b.y - a.y) * 0.28;
    const zone = el.closest('.zone3d');
    const m = zone && /rotate\((-?[\d.]+)deg\)/.exec(zone.style.transform || '');
    if (m) { const r = -Number(m[1]) * Math.PI / 180; [dx, dy] = [dx * Math.cos(r) - dy * Math.sin(r), dx * Math.sin(r) + dy * Math.cos(r)]; dy /= 0.83; }
    const scale = el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1;
    dx /= scale || 1; dy /= scale || 1;
    const len = Math.hypot(dx, dy), cap = 90;
    if (len > cap) { dx *= cap / len; dy *= cap / len; }
    el.animate([{ translate: '0 0', scale: '1' }, { translate: `${-dx * 0.15}px ${-dy * 0.15}px`, scale: '1.04', offset: 0.25 }, { translate: `${dx}px ${dy}px`, scale: '1.12', offset: 0.55 }, { translate: '0 0', scale: '1' }],
      { duration: 520 * k(), easing: 'ease-in-out' });
    if (window.Sound) Sound.play('attack');
  }
  // A card flies from where it was played to where it lands on the table.
  function fly(cardEl, fromRect, toEl, colour) {
    if (window.Sound) Sound.play('play');
    if (!cardEl || !fromRect || !toEl || off() || reduced()) { if (toEl) burst(toEl, colour); return; }
    const to = toEl.getBoundingClientRect();
    const box = document.createElement('div');
    box.className = 'fx-fly';
    box.append(cardEl);
    document.body.append(box);
    const w = cardEl.getBoundingClientRect().width || 100;
    const s0 = fromRect.width / w, s1 = to.width / w;
    toEl.style.opacity = '0';
    // a curved path: it swings out to one side, like a body in orbit
    const a = { x: fromRect.left, y: fromRect.top }, b = { x: to.left, y: to.top };
    const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 1, side = dx >= 0 ? -1 : 1;
    const bend = Math.min(220, dist * 0.45) * side;
    const c = { x: (a.x + b.x) / 2 + (-dy / dist) * bend, y: (a.y + b.y) / 2 + (dx / dist) * bend - 40 };
    const at = t => ({ x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y });
    const frames = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, q = at(t), q2 = at(Math.min(1, t + 0.04));
      const tilt = Math.max(-18, Math.min(18, Math.atan2(q2.y - q.y, q2.x - q.x) * 180 / Math.PI * 0.15)) * (1 - t);
      const sc = s0 + (s1 - s0) * t + Math.sin(Math.PI * t) * 0.18 * Math.max(s0, s1);
      frames.push({ transform: `translate(${q.x}px, ${q.y}px) scale(${sc}) rotate(${tilt}deg)`, opacity: t === 0 ? 0.9 : 1, offset: t });
    }
    // the orbit line, from card centre to card centre
    const svg = svgLayer(), hw = w * s0 / 2, hh = hw * 1.4;
    const ca = { x: a.x + fromRect.width / 2, y: a.y + fromRect.height / 2 }, cb = { x: b.x + to.width / 2, y: b.y + to.height / 2 };
    const cc = { x: c.x + (fromRect.width + to.width) / 4, y: c.y + (fromRect.height + to.height) / 4 };
    const orbit = orbitLine(svg, ca, cc, cc, cb, colour || '#d8b25a');
    const dur = 640 * k(), t0 = performance.now();
    const trace = now => { const t = Math.min(1, (now - t0) / dur); orbit.reveal(1 - Math.pow(1 - t, 2)); if (t < 1) requestAnimationFrame(trace); };
    requestAnimationFrame(trace);
    void hw; void hh;
    box.animate(frames, { duration: dur, easing: 'cubic-bezier(.35,.1,.25,1)', fill: 'forwards' })
      .onfinish = () => { box.remove(); toEl.style.opacity = ''; orbit.fade(); burst(toEl, colour); };
  }
  // A spell: the card rises over the table, then bursts into light.
  function cast(cardEl, fromRect, atEl, colour) {
    if (window.Sound) Sound.play('play');
    if (!cardEl || off() || reduced()) { if (atEl) burst(atEl, colour); return; }
    const box = document.createElement('div');
    box.className = 'fx-fly';
    box.append(cardEl);
    document.body.append(box);
    const p = atEl ? centre(atEl) : { x: innerWidth / 2, y: innerHeight / 2 };
    const w = cardEl.getBoundingClientRect().width || 100, hgt = w * 1.4;
    const from = fromRect || { left: p.x - w / 2, top: innerHeight, width: w };
    box.animate([
      { transform: `translate(${from.left}px, ${from.top}px) scale(${from.width / w})`, opacity: 0.9 },
      { transform: `translate(${p.x - w / 2}px, ${p.y - hgt / 2}px) scale(1.05)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${p.x - w / 2}px, ${p.y - hgt / 2}px) scale(1.1)`, opacity: 1, offset: 0.75 },
      { transform: `translate(${p.x - w / 2}px, ${p.y - hgt / 2}px) scale(.6)`, opacity: 0 }], { duration: 900 * k(), easing: 'ease-out', fill: 'forwards' }).onfinish = () => box.remove();
    setTimeout(() => { ring(p, colour, 90); ring(p, '#fff', 60); }, 620 * k());
  }
  // A Trap snaps shut; a Parry raises a hex shield.
  function snap(el, colour = '#ff654d') {
    if (window.Sound) Sound.play('trap');
    if (!el || off() || reduced()) return;
    const p = centre(el), svg = svgLayer();
    for (const side of [-1, 1]) {
      const jaw = make('path', { d: 'M-46 0 Q0 -40 46 0', fill: 'none', stroke: colour, 'stroke-width': 6, 'stroke-linecap': 'round' });
      svg.append(jaw);
      jaw.animate([{ transform: `translate(${p.x}px, ${p.y + side * 60}px) scale(1, ${side})`, opacity: 0 },
        { transform: `translate(${p.x}px, ${p.y + side * 6}px) scale(1, ${side})`, opacity: 1, offset: 0.45 },
        { transform: `translate(${p.x}px, ${p.y + side * 4}px) scale(1.2, ${side})`, opacity: 0 }], { duration: 700 * k(), easing: 'cubic-bezier(.6,0,.4,1)', fill: 'forwards' }).onfinish = () => jaw.remove();
    }
    setTimeout(() => { ring(p, colour, 80); shake(0.6); }, 320 * k());
  }
  function parryShield(el, colour = '#79c5d6') {
    if (window.Sound) Sound.play('parry');
    if (!el || off() || reduced()) { if (el) num(el, 'Parry!', colour); return; }
    const p = centre(el), svg = svgLayer();
    const hex = r => Array.from({ length: 6 }, (_, i) => { const a = Math.PI / 6 + i * Math.PI / 3; return (Math.cos(a) * r).toFixed(1) + ',' + (Math.sin(a) * r).toFixed(1); }).join(' ');
    const g = make('g', {});
    g.append(make('polygon', { points: hex(58), fill: 'rgba(121, 197, 214, .16)', stroke: colour, 'stroke-width': 3 }), make('polygon', { points: hex(40), fill: 'none', stroke: '#fff', 'stroke-width': 1.5, opacity: 0.7 }));
    svg.append(g);
    g.animate([{ transform: `translate(${p.x}px, ${p.y + 30}px) scale(.3)`, opacity: 0 }, { transform: `translate(${p.x}px, ${p.y}px) scale(1.05)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${p.x}px, ${p.y}px) scale(1)`, opacity: 1, offset: 0.75 }, { transform: `translate(${p.x}px, ${p.y}px) scale(1.3)`, opacity: 0 }], { duration: 1300 * k(), easing: 'ease-out', fill: 'forwards' }).onfinish = () => g.remove();
    num(el, 'Parry!', colour);
  }

  // ---------- Nova cinematics ----------
  // A normal Nova: a quick dim and the card zooms in as its frame cracks.
  // A signature Nova: the Pilot sweeps in, the frame cracks open and light
  // floods the screen in the Pilot's colours. Click or tap to skip.
  function nova({ cardEl, pilotEl, colours = ['#dbb764', '#88a8f2'], title = '', sub = '', signature = false }) {
    if (off() || !cardEl) return Promise.resolve();
    if (window.Sound) Sound.play(signature ? 'signature' : 'nova');
    const ms = (signature ? 2700 : 1300) * (reduced() ? 0.6 : 1) * k();
    const el = document.createElement('div');
    el.className = 'fx-nova' + (signature ? ' signature' : '') + (reduced() ? ' calm' : '');
    el.style.setProperty('--n1', colours[0]); el.style.setProperty('--n2', colours[1] || colours[0]);
    el.style.setProperty('--nova-ms', ms + 'ms');
    el.setAttribute('role', 'status');
    el.innerHTML = '<div class="nv-rays"></div><div class="nv-pilot"></div><div class="nv-card"></div><div class="nv-title"><strong></strong><span></span></div><div class="nv-skip">Click to skip</div>';
    el.querySelector('.nv-card').append(cardEl);
    if (signature && pilotEl) el.querySelector('.nv-pilot').append(pilotEl);
    el.querySelector('strong').textContent = title;
    el.querySelector('.nv-title span').textContent = sub;
    document.body.append(el);
    return new Promise(done => {
      let over = false;
      const end = () => { if (over) return; over = true; el.classList.add('leaving'); setTimeout(() => { el.remove(); done(); }, 260); };
      el.addEventListener('click', end);
      if (!reduced()) {
        setTimeout(() => {
          if (over) return;
          const r = el.querySelector('.nv-card').getBoundingClientRect();
          const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          debris(c, [...colours, '#ffffff'], signature ? 40 : 18, signature ? 420 : 220, r);
          ring(c, colours[0], signature ? 260 : 150);
          if (signature) { shockwave(c, colours[1] || colours[0]); shake(1.2); }
        }, (signature ? 0.42 : 0.3) * ms);
      }
      setTimeout(end, ms);
    });
  }

  // A sweep across the screen when your turn starts.
  // Your turn: two orbit lines (brass and ice) sweep in from the edges and
  // meet in the middle; where they cross, the words appear.
  function sweep(text) {
    if (window.Sound) Sound.play('turn');
    if (off()) return;
    const ms = (reduced() ? 1200 : 2000) * k();
    const el = document.createElement('div');
    el.className = 'fx-converge';
    el.setAttribute('role', 'status');
    const W = innerWidth, H = innerHeight, cx = W / 2, cy = H * 0.42;
    if (!reduced()) {
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const rx = W * 0.62, ry = H * 0.2;
      const arcs = [
        { d: `M${cx - rx} ${cy + ry * 1.6} A${rx} ${ry} -8 0 1 ${cx + rx * 0.08} ${cy}`, c: '#d8b25a' },
        { d: `M${cx + rx} ${cy - ry * 1.6} A${rx} ${ry} -8 0 1 ${cx - rx * 0.08} ${cy}`, c: '#8fd8e8' }];
      for (const a of arcs) {
        const glow = make('path', { d: a.d, fill: 'none', stroke: a.c, 'stroke-width': 10, opacity: 0.18, 'stroke-linecap': 'round' });
        const line = make('path', { d: a.d, fill: 'none', stroke: a.c, 'stroke-width': 2.2, 'stroke-linecap': 'round' });
        svg.append(glow, line);
        for (const p of [glow, line]) {
          const len = p.getTotalLength();
          p.style.strokeDasharray = `${len} ${len}`;
          p.animate([{ strokeDashoffset: len, opacity: 1 }, { strokeDashoffset: 0, opacity: 1, offset: 0.38 }, { strokeDashoffset: 0, opacity: 1, offset: 0.7 }, { strokeDashoffset: -len, opacity: 0 }],
            { duration: ms, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' });
        }
      }
      const flare = make('circle', { cx, cy, r: 4, fill: '#fff' });
      svg.append(flare);
      flare.animate([{ r: 0, opacity: 0 }, { r: 0, opacity: 0, offset: 0.34 }, { r: 26, opacity: 1, offset: 0.42 }, { r: 90, opacity: 0, offset: 0.7 }, { r: 90, opacity: 0 }], { duration: ms, fill: 'forwards' });
      el.append(svg);
    }
    const word = document.createElement('div');
    word.className = 'fx-converge-text';
    word.textContent = text;
    word.style.top = (cy / H * 100) + '%';
    word.style.animationDuration = ms + 'ms';
    el.append(word);
    document.body.append(el);
    setTimeout(() => el.remove(), ms + 50);
  }
  // Fireworks for the winner.
  function fireworks(colours = ['#dbb764', '#79c5d6', '#88a8f2', '#ff7f6b'], n = 9) {
    if (off() || reduced()) return;
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        const p = { x: innerWidth * (0.15 + Math.random() * 0.7), y: innerHeight * (0.15 + Math.random() * 0.45) };
        const c = colours[i % colours.length];
        ring(p, c, 90 + Math.random() * 70);
        debris(p, [c, '#fff'], 14, 150);
      }, i * 330 * k());
    }
  }

  // A big title across the screen: a new round modifier, or the Forge changing.
  // Banners queue up, so two in a row don't overlap.
  let bannerFree = 0;
  function banner(text, sub, kind = 'modifier') {
    if (off()) return;
    const wait = bannerFree - Date.now();
    if (wait > 0) { bannerFree += (reduced() ? 1800 : 2600) * k(); setTimeout(() => show(text, sub, kind), wait); return; }
    bannerFree = Date.now() + (reduced() ? 1800 : 2600) * k();
    show(text, sub, kind);
  }
  function show(text, sub, kind) {
    if (window.Sound) Sound.play(kind === 'forge' ? 'forge' : 'modifier');
    const el = document.createElement('div');
    el.className = 'fx-banner ' + kind;
    el.setAttribute('role', 'status');
    const t = document.createElement('strong'); t.textContent = text; el.append(t);
    if (sub) { const s = document.createElement('span'); s.textContent = sub; el.append(s); }
    const ms = (reduced() ? 1800 : 2600) * k();
    el.style.animationDuration = ms + 'ms';
    document.body.append(el);
    setTimeout(() => el.remove(), ms);
  }

  return { brassShatter, orbitLine, cinema, tracer, hitStop, lockOnAt, shoot, num, block, crystals, burst, down, shatter, dissolve, lunge, fly, cast, snap, parryShield, nova, sweep, fireworks, shake, tierOf,
    flash, banner, setSpeed, getSpeed, setShake, getShake };
})();
