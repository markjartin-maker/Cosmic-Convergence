// The main menu: a little solar system. The sun is the game; each page is
// a planet on its own orbit. Hover (or focus) a planet to slow it down and
// see what it is; click it to fly in. Admin-only pages are only there for
// admins. With reduced motion, the planets stand still.
window.HomeView = (() => {
  const { h } = U;
  const S = () => App.state;
  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const PLANETS = [
    { id: 'play', name: 'Play', text: 'Matches and rooms', size: 76, cls: 'p-play', angle: 0.5, speed: 0.16 },
    { id: 'decks', name: 'Decks', text: 'Build and share decks', size: 62, cls: 'p-decks', angle: 2.4, speed: 0.12 },
    { id: 'cards', name: 'Cards', text: 'The card library', size: 96, cls: 'p-cards', angle: 4.2, speed: 0.085 },
    { id: 'requests', name: 'Requests', text: 'Ask for cards to be automated', size: 42, cls: 'p-requests', angle: 3.3, speed: 0.075 },
    { id: 'maker', name: 'Card maker', text: 'Make and edit cards', size: 56, cls: 'p-maker', angle: 5.7, speed: 0.065, admin: true },
    { id: 'editors', name: 'Editors', text: 'Rules, Shop, sounds and more', size: 46, cls: 'p-editors', angle: 1.3, speed: 0.05, admin: true },
  ];

  function render(el) {
    const admin = S().me.admin;
    const list = PLANETS.filter(p => !p.admin || admin).map(p => ({ ...p }));
    const total = S().cards.length;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'orbits');
    svg.setAttribute('aria-hidden', 'true');
    const sun = h('div', { class: 'sun', 'aria-hidden': 'true' }, h('div', { class: 'corona' }), h('div', { class: 'sun-core' }));
    const sys = h('div', { class: 'system' }, svg, sun);
    const moon = h('span', { class: 'moon', 'aria-hidden': 'true' });
    const turnNote = h('span', { class: 'planet-note', hidden: true });

    for (const p of list) {
      p.el = h('button', { class: 'planet ' + p.cls, style: { '--s': p.size + 'px' }, 'aria-label': `${p.name}: ${p.text}`,
        on: { click: () => fly(p), mouseenter: () => (p.hover = true), mouseleave: () => (p.hover = false), focus: () => (p.hover = true), blur: () => (p.hover = false) } },
        h('span', { class: 'planet-body' }), p.id === 'decks' ? h('span', { class: 'planet-ring' }) : null, p.id === 'play' ? moon : null,
        h('span', { class: 'planet-label' }, h('strong', null, p.name), h('small', null, p.text), p.id === 'play' ? turnNote : null));
      sys.append(p.el);
    }

    el.append(h('section', { class: 'home-solar' },
      h('div', { class: 'starfield', 'aria-hidden': 'true' }),
      h('header', { class: 'solar-head' },
        h('h1', null, h('span', { class: 'title-main' }, 'Cosmic Convergence'), h('span', { class: 'title-sub' }, 'Worlds Collide')),
        h('p', { class: 'muted' }, `Welcome back, ${S().me.name}. Pick a planet.`)),
      sys,
      h('footer', { class: 'solar-foot' },
        h('span', { class: 'muted' }, total ? `${total} cards in the library` : 'The library is empty.'),
        admin && total === 0 ? h('button', { class: 'btn sm', on: { click: () => CardViews.loadStarter() } }, `Load the ${Starter.CARDS.length} starter cards`) : null)));

    // Lay out the orbits for the space we have.
    let W = 0, H = 0, cx = 0, cy = 0, radii = [], tilt = 0.42, scale = 1;
    function layout() {
      const r = sys.getBoundingClientRect();
      W = r.width; H = r.height; cx = W / 2; cy = H / 2;
      const narrow = W < 640;
      tilt = narrow ? 0.95 : Math.min(0.5, (H * 0.36) / (W * 0.46));
      scale = narrow ? 0.72 : 1;
      const maxA = Math.min(W * 0.44, narrow ? H * 0.38 / tilt : W);
      const n = list.length;
      radii = list.map((p, i) => maxA * (0.34 + 0.66 * (i + 1) / n));
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.replaceChildren(...radii.map(a => {
        const e = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
        e.setAttribute('cx', cx); e.setAttribute('cy', cy); e.setAttribute('rx', a); e.setAttribute('ry', a * tilt);
        return e;
      }));
      sun.style.setProperty('--sun', Math.round(Math.min(150, maxA * 0.42)) + 'px');
      place();
    }
    function place() {
      list.forEach((p, i) => {
        const a = radii[i], x = cx + a * Math.cos(p.angle), y = cy + a * tilt * Math.sin(p.angle);
        const depth = Math.sin(p.angle); // in front of the sun when positive
        const sc = scale * (0.86 + 0.14 * (depth + 1) / 2) * (p.hover ? 1.22 : 1);
        p.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${sc.toFixed(3)})`;
        p.el.style.zIndex = depth > 0 ? 20 + Math.round(depth * 10) : 5 + Math.round((depth + 1) * 4);
        p.el.classList.toggle('hovered', !!p.hover);
      });
    }

    // The orbits turn slowly; a hovered planet nearly stops.
    let last = performance.now(), raf = 0, alive = true;
    function frame(now) {
      if (!alive) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      for (const p of list) p.angle += p.speed * dt * (p.hover ? 0.15 : 1);
      place();
      raf = requestAnimationFrame(frame);
    }
    const ro = new ResizeObserver(layout);
    ro.observe(sys);
    layout();
    if (!reduced()) raf = requestAnimationFrame(frame);
    App.onCleanup(() => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); });

    // Flying in: the planet grows to fill the screen, then the page opens.
    function fly(p) {
      if (reduced()) { App.go(p.id); return; }
      const r = p.el.querySelector('.planet-body').getBoundingClientRect();
      const zoom = h('div', { class: 'planet-zoom ' + p.cls, 'aria-hidden': 'true' }, h('span', { class: 'planet-body' }));
      Object.assign(zoom.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      document.body.append(zoom);
      const cover = (Math.hypot(innerWidth, innerHeight) * 2.2) / r.width;
      const cxv = innerWidth / 2 - (r.left + r.width / 2), cyv = innerHeight / 2 - (r.top + r.height / 2);
      zoom.animate([{ transform: 'translate(0, 0) scale(1)' }, { transform: `translate(${cxv}px, ${cyv}px) scale(${cover})` }], { duration: 620, easing: 'cubic-bezier(.6,0,.4,1)', fill: 'forwards' })
        .onfinish = () => {
          App.go(p.id);
          zoom.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: 'forwards' }).onfinish = () => zoom.remove();
        };
    }

    // A moon pulses by the home world when it's your turn in a match.
    S().backend.listMatches().then(ms => {
      const mine = ms.filter(m => m.status === 'playing' && m.turn === S().me.id).length;
      if (!mine || !alive) return;
      moon.classList.add('pulse');
      turnNote.hidden = false;
      turnNote.textContent = mine === 1 ? 'Your turn in a match' : `Your turn in ${mine} matches`;
      list.find(p => p.id === 'play').el.setAttribute('aria-label', `Play: ${turnNote.textContent}`);
    }).catch(() => {});
  }

  return { render };
})();
