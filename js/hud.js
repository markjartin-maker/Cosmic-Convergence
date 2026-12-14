// The cockpit: your Pilot, Battle reactor, Shield matrix and Stardust,
// drawn as a ship's console under the table, plus the living backdrop
// (parallax stars, nebula, shooting stars) and small screen effects.
//
// The table repaints often, so every builder here takes the previous
// value too: the element is drawn at the old value and slides to the new
// one (Hud.play runs after each paint). Looping animations use the
// --clock variable as a negative delay, so a repaint never restarts them.
window.Hud = (() => {
  const h = U.h;
  const quiet = () => (window.Anim && Anim.getSpeed() === 'off') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const clock = () => `-${((performance.now() / 1000) % 3600).toFixed(2)}s`;

  // ---------- Battle reactor ----------
  // 20 cells (5% each), plasma flowing through the filled part, a notch at
  // the attack cost, and a "charged" state when you can attack.
  function battleGauge(val, prev, cost, opts = {}) {
    const charged = val >= cost;
    const attacks = cost > 0 ? Math.floor(val / cost) : 0;
    const from = prev == null ? val : prev;
    const ignite = prev != null && prev < cost && val >= cost;
    return h('div', { class: 'gauge battle' + (charged ? ' charged' : '') + (opts.compact ? ' compact' : ''), title: `Battle Bar: ${val}%. An attack costs ${cost}%.`, dataset: ignite ? { ignite: 'Attack ready!' } : {} },
      h('div', { class: 'g-head' },
        h('span', { class: 'g-icon', 'aria-hidden': 'true' }),
        h('span', { class: 'g-label' }, 'Battle'),
        h('span', { class: 'g-val', dataset: { count: val, from } }, h('b', null, String(from)), '%'),
        h('span', { class: 'g-sub' }, charged ? (attacks > 1 ? `${attacks} attacks ready` : 'Attack ready') : `${cost - val}% to attack`)),
      h('div', { class: 'g-track' },
        h('div', { class: 'g-cells', 'aria-hidden': 'true' }),
        h('div', { class: 'g-fill', style: { width: from + '%' }, dataset: { to: val } }, h('span', { class: 'g-plasma' }), h('span', { class: 'g-tip' })),
        cost > 0 && cost < 100 ? h('div', { class: 'g-mark', style: { left: cost + '%' } }, h('small', null, 'Attack')) : null,
        charged ? h('div', { class: 'g-sparks', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4, 5].map(i => h('i', { style: { '--i': i } }))) : null));
  }

  // ---------- Shield matrix ----------
  // 10 hexes (10% each) that fill like crystal; all 10 = armed.
  function shieldMatrix(val, prev, opts = {}) {
    const from = prev == null ? val : prev;
    const fill = (v, i) => clamp((v - i * 10) / 10, 0, 1);
    const ignite = prev != null && prev < 100 && val >= 100;
    return h('div', { class: 'gauge shield' + (val >= 100 ? ' armed' : '') + (opts.compact ? ' compact' : ''), title: `Shield Bar: ${val}%. At 100% it blocks the next attack.`, dataset: ignite ? { ignite: 'Shield armed!' } : {} },
      h('div', { class: 'g-head' },
        h('span', { class: 'g-icon', 'aria-hidden': 'true' }),
        h('span', { class: 'g-label' }, 'Shield'),
        h('span', { class: 'g-val', dataset: { count: val, from } }, h('b', null, String(from)), '%'),
        h('span', { class: 'g-sub' }, val >= 100 ? 'Armed: blocks the next attack' : 'Grows when you take damage')),
      h('div', { class: 'hexes', 'aria-hidden': 'true' }, Array.from({ length: 10 }, (_, i) =>
        h('span', { class: 'hex' + (fill(val, i) >= 1 ? ' full' : '') }, h('i', { style: { transform: `scaleY(${fill(from, i)})` }, dataset: { to: fill(val, i) } })))));
  }

  // ---------- Pilot with an HP ring ----------
  function pilotRing(p, pilotDef, colours, max, prevHp) {
    const R = 34, C = 2 * Math.PI * R;
    const ratio = clamp(p.hp / max, 0, 1), from = clamp((prevHp == null ? p.hp : prevHp) / max, 0, 1);
    const tone = ratio > 0.6 ? '#5dffa5' : ratio > 0.3 ? '#dbb764' : '#ff654d';
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 80 80'); svg.setAttribute('class', 'hp-ring'); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = `<circle cx="40" cy="40" r="${R}" class="hp-back"/>`
      + `<circle cx="40" cy="40" r="${R}" class="hp-ticks" stroke-dasharray="1 ${(C / 25 - 1).toFixed(2)}"/>`
      + `<circle cx="40" cy="40" r="${R}" class="hp-arc" stroke="${tone}" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - from)).toFixed(2)}" data-to="${(C * (1 - ratio)).toFixed(2)}"/>`;
    const art = pilotDef && pilotDef.image_url
      ? { backgroundImage: `url("${pilotDef.image_url}")` }
      : { backgroundImage: `radial-gradient(circle at 35% 30%, ${colours[0]}, ${colours[1] || colours[0]} 60%, #0a101e)` };
    const initials = pilotDef ? pilotDef.name.split(/[\s,]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('') : '?';
    return h('div', { class: 'ck-pilot' + (ratio <= 0.3 ? ' critical' : ''), style: { '--pc1': colours[0], '--pc2': colours[1] || colours[0], '--tone': tone } },
      h('div', { class: 'ck-portrait' }, svg, h('div', { class: 'ck-face', style: art }, pilotDef && pilotDef.image_url ? null : h('span', null, initials)), h('div', { class: 'ck-orbit', 'aria-hidden': 'true' }, h('i'))),
      h('div', { class: 'ck-hp' }, h('span', { class: 'ck-hp-num', dataset: { count: p.hp, from: prevHp == null ? p.hp : prevHp } }, String(prevHp == null ? p.hp : prevHp)), h('small', null, `/ ${max} HP`)),
      ratio <= 0.3 && p.hp > 0 ? h('span', { class: 'ck-alarm' }, 'Hull critical') : null);
  }

  // ---------- Stardust counter ----------
  function dust(val, prev) {
    const from = prev == null ? val : prev;
    return h('div', { class: 'ck-dust', title: 'Stardust' },
      h('span', { class: 'ck-dust-icon', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
      h('span', { class: 'ck-dust-num', dataset: { count: val, from } }, String(from)),
      h('small', null, 'Stardust'));
  }

  // After a paint: slide fills, roll numbers, and pop "+25%" floaters.
  function play(root) {
    if (!root) return;
    const still = quiet();
    root.querySelectorAll('.g-fill[data-to]').forEach(el => {
      const to = Number(el.dataset.to), from = parseFloat(el.style.width);
      if (to === from) return;
      if (still) { el.style.width = to + '%'; return; }
      const gauge = el.closest('.gauge');
      gauge.classList.add(to > from ? 'gaining' : 'draining');
      requestAnimationFrame(() => requestAnimationFrame(() => { el.style.width = to + '%'; }));
      setTimeout(() => gauge.classList.remove('gaining', 'draining'), 1200);
      floater(gauge.querySelector('.g-track'), `${to > from ? '+' : '−'}${Math.abs(Math.round(to - from))}%`, to > from ? 'up battle' : 'down');
    });
    root.querySelectorAll('.hex i[data-to]').forEach((el, i) => {
      const to = Number(el.dataset.to);
      if (still) { el.style.transform = `scaleY(${to})`; return; }
      setTimeout(() => { el.style.transform = `scaleY(${to})`; }, 60 + i * 45);
    });
    const sh = root.querySelector('.gauge.shield .g-val');
    if (sh && !still && Number(sh.dataset.count) !== Number(sh.dataset.from)) {
      const d = Number(sh.dataset.count) - Number(sh.dataset.from);
      floater(root.querySelector('.gauge.shield .hexes'), `${d > 0 ? '+' : '−'}${Math.abs(d)}%`, d > 0 ? 'up shield' : 'down');
    }
    root.querySelectorAll('.hp-arc[data-to]').forEach(el => {
      const to = el.dataset.to;
      if (el.getAttribute('stroke-dashoffset') === to) return;
      if (still) { el.setAttribute('stroke-dashoffset', to); return; }
      const pilot = el.closest('.ck-pilot');
      const hurt = Number(to) > Number(el.getAttribute('stroke-dashoffset'));
      pilot.classList.add(hurt ? 'hurt' : 'healed');
      setTimeout(() => pilot.classList.remove('hurt', 'healed'), 900);
      requestAnimationFrame(() => requestAnimationFrame(() => el.setAttribute('stroke-dashoffset', to)));
    });
    root.querySelectorAll('[data-count]').forEach(el => roll(el, still));
    // Crossing a threshold (attack ready, shield armed) is a moment.
    root.querySelectorAll('.gauge[data-ignite]').forEach((g, i) => {
      if (still) return;
      setTimeout(() => {
        g.classList.add('ignite');
        floater(g.querySelector('.g-head'), g.dataset.ignite, 'big ' + (g.classList.contains('shield') ? 'up shield' : 'up battle'));
        if (window.Sound) Sound.play('reveal');
        setTimeout(() => g.classList.remove('ignite'), 1400);
      }, 700 + i * 900);
    });
    // The console powers up when your turn begins.
    const ck = root.querySelector('.cockpit[data-power]');
    if (ck && !still) { ck.classList.add('power-up'); setTimeout(() => ck.classList.remove('power-up'), 1500); }
  }
  // Count a number from its old value to its new one.
  function roll(el, still) {
    const to = Number(el.dataset.count), from = Number(el.dataset.from);
    const target = el.querySelector('b') || el;
    if (to === from || still) { target.textContent = String(to); return; }
    const t0 = performance.now(), dur = 650;
    el.classList.add(to > from ? 'rolling-up' : 'rolling-down');
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      target.textContent = String(Math.round(from + (to - from) * e));
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
      else { target.textContent = String(to); el.classList.remove('rolling-up', 'rolling-down'); }
    };
    requestAnimationFrame(step);
  }
  function floater(anchor, text, kind) {
    if (!anchor || quiet()) return;
    const r = anchor.getBoundingClientRect();
    const f = h('div', { class: 'hud-floater ' + kind }, text);
    f.style.left = (r.left + r.width / 2) + 'px'; f.style.top = (r.top - 6) + 'px';
    document.body.append(f);
    setTimeout(() => f.remove(), 1300);
  }

  // Glitter flying from a point to the Stardust counter.
  function dustTrail(fromEl, n = 12) {
    const to = document.querySelector('.ck-dust-icon, .stardust.big');
    if (!fromEl || !to || quiet()) return;
    const a = fromEl.getBoundingClientRect(), b = to.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2, bx = b.left + b.width / 2, by = b.top + b.height / 2;
    for (let i = 0; i < n; i++) {
      const g = h('i', { class: 'dust-mote' });
      document.body.append(g);
      const mx = (ax + bx) / 2 + (Math.random() - 0.5) * 260, my = Math.min(ay, by) - 60 - Math.random() * 120;
      g.animate([
        { transform: `translate(${ax}px, ${ay}px) scale(.4)`, opacity: 0 },
        { transform: `translate(${mx}px, ${my}px) scale(1.3)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${bx}px, ${by}px) scale(.5)`, opacity: 0.9 }],
        { duration: 700 + Math.random() * 400, delay: i * 35, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'backwards' }).onfinish = () => {
        g.remove();
        if (i === n - 1) { to.classList.remove('dust-hit'); void to.offsetWidth; to.classList.add('dust-hit'); }
      };
    }
  }

  // A small announcement that slides in at the top right.
  function toast(title, sub) {
    if (quiet()) return;
    const t = h('div', { class: 'fx-toast' }, h('span', { class: 'fx-toast-icon', 'aria-hidden': 'true' }), h('div', null, h('strong', null, title), sub ? h('small', null, sub) : null));
    document.body.append(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3200);
  }

  // ---------- the living backdrop ----------
  // Layers inside the stage: far, mid and near stars (parallax with the
  // mouse), drifting nebula clouds, and a slow aurora over the table.
  function backdrop() {
    return h('div', { class: 'space-bg', 'aria-hidden': 'true' },
      h('div', { class: 'nebula n1' }), h('div', { class: 'nebula n2' }), h('div', { class: 'nebula n3' }),
      h('div', { class: 'stars far' }), h('div', { class: 'stars mid' }), h('div', { class: 'stars near' }),
      h('div', { class: 'planet-far' }));
  }
  let ambientOn = false, starTimer = 0;
  function startAmbient() {
    if (ambientOn) return;
    ambientOn = true;
    document.addEventListener('pointermove', parallax, { passive: true });
    const shoot = () => {
      starTimer = setTimeout(shoot, 5000 + Math.random() * 9000);
      if (quiet() || document.hidden) return;
      const stage = document.querySelector('.stage3d .space-bg') || document.querySelector('.board');
      if (!stage) return;
      const s = h('i', { class: 'shooting-star' });
      const y = 4 + Math.random() * 30, x = 10 + Math.random() * 70, ang = 18 + Math.random() * 22;
      Object.assign(s.style, { left: x + '%', top: y + '%', '--ang': ang + 'deg' });
      stage.append(s);
      setTimeout(() => s.remove(), 1600);
    };
    starTimer = setTimeout(shoot, 2500);
  }
  function stopAmbient() {
    ambientOn = false;
    clearTimeout(starTimer);
    document.removeEventListener('pointermove', parallax);
    document.documentElement.style.removeProperty('--px');
    document.documentElement.style.removeProperty('--py');
  }
  let raf = 0, lastDust = 0;
  function parallax(e) {
    if (quiet()) return;
    // A faint comet trail behind the pointer while it's over the table.
    const now = performance.now();
    if (now - lastDust > 40 && e.target && e.target.closest && e.target.closest('.stage3d')) {
      lastDust = now;
      const d = document.createElement('i');
      d.className = 'cursor-dust';
      d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px';
      d.style.setProperty('--dx', ((Math.random() - 0.5) * 24).toFixed(0) + 'px');
      document.body.append(d);
      setTimeout(() => d.remove(), 700);
    }
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const x = (e.clientX / window.innerWidth - 0.5) * 2, y = (e.clientY / window.innerHeight - 0.5) * 2;
      document.documentElement.style.setProperty('--px', x.toFixed(3));
      document.documentElement.style.setProperty('--py', y.toFixed(3));
    });
  }

  // Hand cards tilt toward the pointer, with a glare that follows it.
  function tiltHand(root) {
    if (!root || quiet()) return;
    root.querySelectorAll('.fan-card > .cc-card').forEach(el => {
      if (el.dataset.tilt) return;
      el.dataset.tilt = '1';
      el.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        el.style.setProperty('--tx', (x * 16).toFixed(1) + 'deg');
        el.style.setProperty('--ty', (-y * 16).toFixed(1) + 'deg');
        el.style.setProperty('--gx', ((x + 0.5) * 100).toFixed(0) + '%');
        el.style.setProperty('--gy', ((y + 0.5) * 100).toFixed(0) + '%');
        el.classList.add('tilting');
      });
      el.addEventListener('pointerleave', () => { el.classList.remove('tilting'); el.style.removeProperty('--tx'); el.style.removeProperty('--ty'); });
    });
  }

  return { battleGauge, shieldMatrix, pilotRing, dust, play, floater, dustTrail, toast, backdrop, startAmbient, stopAmbient, tiltHand, clock, quiet };
})();
