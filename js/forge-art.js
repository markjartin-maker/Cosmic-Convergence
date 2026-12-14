// The objects that stand in the middle of the Forge: the Star Cannon and
// the Shop, drawn in SVG. The cannon turns to aim, charges its coils,
// recoils and flashes; its ammo drum shows the loaded shots. The Shop
// floats, its sign flickers, a drone circles it, and its pods light up
// when you can shop.
window.ForgeArt = (() => {
  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fast = () => window.Anim && Anim.getSpeed() === 'fast';
  const off = () => window.Anim && Anim.getSpeed() === 'off';
  const PIVOT = [190, 191], REST = 14, SLOTS = 6;

  function roundsSvg(n) {
    let s = '';
    for (let i = 0; i < SLOTS; i++) {
      const a = -Math.PI / 2 + (i / SLOTS) * Math.PI * 2, x = (250 + Math.cos(a) * 8).toFixed(1), y = (191 + Math.sin(a) * 8).toFixed(1);
      s += `<circle class="cn-round${i < n ? ' on' : ''}" cx="${x}" cy="${y}" r="3.3"/>`;
    }
    return s;
  }

  // The Star Cannon. rounds: how many shots are loaded (the drum shows up to 6).
  function cannon({ rounds = 0, extra = 0 } = {}) {
    const el = document.createElement('div');
    el.className = 'forge-object cannon';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<svg class="fo-svg" viewBox="0 120 300 215">
      <ellipse cx="190" cy="318" rx="118" ry="18" class="fo-shadow"/>
      <ellipse cx="190" cy="300" rx="92" ry="26" fill="#18233c"/>
      <rect x="98" y="262" width="184" height="38" fill="#1f2b48"/>
      <ellipse cx="190" cy="262" rx="92" ry="26" fill="#2d3d64"/>
      <ellipse cx="190" cy="262" rx="74" ry="20" class="cn-light" fill="none" stroke="#79c5d6" stroke-width="3"/>
      <circle cx="120" cy="284" r="4" fill="#dbb764"/><circle cx="190" cy="292" r="4" fill="#dbb764"/><circle cx="260" cy="284" r="4" fill="#dbb764"/>
      <path d="M162 258 L172 196 L208 196 L218 258 Z" fill="#344670"/>
      <path d="M172 196 L208 196 L200 186 L180 186 Z" fill="#43598b"/>
      <g class="cn-barrel" transform="rotate(${REST} ${PIVOT[0]} ${PIVOT[1]})"><g class="cn-recoil">
        <rect x="196" y="176" width="66" height="30" rx="6" fill="#27365a"/>
        <circle cx="250" cy="191" r="13" fill="#354772"/>
        <g class="cn-drum">${roundsSvg(rounds)}</g>
        <path d="M40 178 L200 170 L200 212 L40 204 Z" fill="#455987"/>
        <path d="M40 178 L200 170 L200 182 L40 186 Z" fill="#657db6"/>
        <path d="M40 200 L200 205 L200 212 L40 204 Z" fill="#2d3d63"/>
        <rect class="cn-coil" x="72" y="172" width="12" height="38" rx="5"/>
        <rect class="cn-coil" x="100" y="171" width="12" height="40" rx="5"/>
        <rect class="cn-coil" x="128" y="170" width="12" height="42" rx="5"/>
        <polygon points="158,168 176,166 184,191 176,216 158,214 150,191" fill="#253458"/>
        <polygon class="cn-core" points="167,178 176,191 167,204 158,191"/>
        <polygon points="167,182 172,191 167,191" fill="#e8eefc"/>
        <path d="M14 191 L40 176 L40 206 Z" fill="#dbb764"/>
        <polygon points="10,191 24,182 22,170 32,178 40,172 36,184 40,191" fill="#e1c37e"/>
        <polygon points="10,191 24,200 22,212 32,204 40,210 36,198 40,191" fill="#c29e4b"/>
        <circle cx="22" cy="191" r="7" fill="#f0e2c1" class="cn-mouth"/>
        <polygon class="cn-flash" points="-30,191 -2,181 4,158 14,181 40,191 14,201 4,224 -2,201"/>
        <circle class="cn-tip" cx="10" cy="191" r="1" fill="none"/>
      </g></g>
      <circle class="cn-pivot" cx="${PIVOT[0]}" cy="${PIVOT[1]}" r="1" fill="none"/>
    </svg>${extra > 0 ? `<span class="fo-more">+${extra}</span>` : ''}`;
    el.dataset.aim = REST;
    return el;
  }

  // The Shop: a little floating market stall.
  function shop({ open = false } = {}) {
    const el = document.createElement('div');
    el.className = 'forge-object shop' + (open ? ' open' : '');
    el.setAttribute('aria-hidden', 'true');
    const drone = reduced() ? '' : `<g class="sh-drone"><circle r="9" fill="#657db6"/><rect x="-10" y="-3" width="20" height="3" fill="#79c5d6"/><circle r="3" fill="#dbb764"/>
      <animateMotion dur="7s" repeatCount="indefinite" path="M 490 196 m -120 0 a 120 30 0 1 0 240 0 a 120 30 0 1 0 -240 0"/></g>`;
    el.innerHTML = `<svg class="fo-svg" viewBox="370 80 250 270">
      <ellipse cx="490" cy="336" rx="120" ry="14" class="fo-shadow"/>
      <g class="sh-body">
        <path d="M440 300 L540 300 L520 318 L460 318 Z" fill="#1f2b48"/>
        <ellipse cx="490" cy="322" rx="22" ry="6" class="sh-thruster"/>
        <path d="M402 250 L578 250 L560 300 L420 300 Z" fill="#26365a"/>
        <rect x="402" y="246" width="176" height="10" rx="3" fill="#dbb764"/>
        <rect x="424" y="186" width="10" height="62" fill="#344670"/>
        <rect x="546" y="186" width="10" height="62" fill="#344670"/>
        <path d="M398 186 L582 186 L590 168 L390 168 Z" fill="#2d3d64"/>
        <path d="M390 168 L590 168 L574 140 L406 140 Z" fill="#43598b"/>
        <path d="M390 168 q10 16 20 0 q10 16 20 0 q10 16 20 0 q10 16 20 0 q10 16 20 0 q10 16 20 0 q10 16 20 0 q10 16 20 0 q10 16 20 0 q10 16 20 0 Z" fill="#dbb764"/>
        <path d="M410 168 q10 16 20 0 Z M450 168 q10 16 20 0 Z M490 168 q10 16 20 0 Z M530 168 q10 16 20 0 Z M570 168 q10 16 20 0 Z" fill="#88a8f2"/>
        <g class="sh-sign">
          <rect x="446" y="96" width="88" height="34" rx="8" fill="#79c5d6" opacity=".22"/>
          <rect x="446" y="96" width="88" height="34" rx="8" fill="none" stroke="#79c5d6" stroke-width="2"/>
          <rect x="486" y="130" width="8" height="10" fill="#79c5d6" opacity=".5"/>
          <polygon points="465,113 470,104 475,113 470,122" fill="#b7e8f3"/>
          <polygon points="490,104 493,111 500,112 494,116 496,123 490,119 484,123 486,116 480,112 487,111" fill="#e1c37e"/>
          <circle cx="515" cy="113" r="7" fill="#97b3f4"/>
        </g>
        <ellipse class="sh-pod" cx="438" cy="236" rx="18" ry="5" fill="#79c5d6"/>
        <ellipse class="sh-pod" cx="490" cy="236" rx="18" ry="5" fill="#dbb764"/>
        <ellipse class="sh-pod" cx="542" cy="236" rx="18" ry="5" fill="#97b3f4"/>
        <polygon points="438,212 447,224 438,236 429,224" fill="#b7e8f3"/>
        <rect x="480" y="208" width="20" height="28" rx="3" fill="#eef2fd"/><rect x="483" y="211" width="14" height="10" fill="#6c93ef"/>
        <circle cx="542" cy="224" r="10" fill="#88a8f2"/><circle cx="539" cy="221" r="3" fill="#e0e9fc"/>
      </g>
      ${drone}
    </svg>`;
    return el;
  }

  // Smoothly sets an SVG group's rotation about the pivot.
  function tween(ms, step) {
    if (off() || reduced() || ms <= 0) { step(1); return Promise.resolve(); }
    return new Promise(done => {
      const t0 = performance.now();
      const f = now => { const t = Math.min(1, (now - t0) / ms); step(t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2); if (t < 1) requestAnimationFrame(f); else done(); };
      requestAnimationFrame(f);
    });
  }
  const wait = ms => new Promise(r => setTimeout(r, off() ? 0 : ms));
  const centre = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  // Turns the cannon to face a target on screen. Targets on the right flip
  // the whole cannon so it never points upside down.
  function aim(obj, targetEl, ms = 450) {
    const barrel = obj.querySelector('.cn-barrel'), pivot = obj.querySelector('.cn-pivot');
    if (!barrel || !pivot || !targetEl) return Promise.resolve();
    const a = centre(pivot), b = centre(targetEl);
    const flip = b.x > a.x + 4;
    obj.classList.toggle('flip', flip);
    const ux = flip ? -(b.x - a.x) : b.x - a.x, uy = b.y - a.y;
    const want = Math.max(-40, Math.min(62, Math.atan2(-uy, -ux) * 180 / Math.PI));
    const from = Number(obj.dataset.aim) || REST;
    obj.dataset.aim = want;
    return tween(ms * (fast() ? 0.5 : 1), e => barrel.setAttribute('transform', `rotate(${(from + (want - from) * e).toFixed(2)} ${PIVOT[0]} ${PIVOT[1]})`));
  }

  // Aim, light the coils one by one, recoil and flash. Resolves with the
  // muzzle tip, where the shot leaves from.
  async function fire(obj, targetEl) {
    if (!obj) return null;
    await aim(obj, targetEl);
    const k = fast() ? 0.5 : 1;
    const coils = [...obj.querySelectorAll('.cn-coil')];
    obj.classList.add('charging');
    for (const c of coils) { c.classList.add('lit'); await wait(110 * k); }
    obj.querySelector('.cn-core') && obj.querySelector('.cn-core').classList.add('hot');
    await wait(120 * k);
    const recoil = obj.querySelector('.cn-recoil'), flash = obj.querySelector('.cn-flash');
    if (flash && !off()) { flash.classList.remove('go'); void flash.getBBox(); flash.classList.add('go'); }
    tween(260 * k, e => recoil.setAttribute('transform', `translate(${(14 * Math.sin(e * Math.PI)).toFixed(2)} 0)`));
    const tip = obj.querySelector('.cn-tip');
    setTimeout(() => { coils.forEach(c => c.classList.remove('lit')); obj.classList.remove('charging'); const core = obj.querySelector('.cn-core'); if (core) core.classList.remove('hot'); }, 420 * k);
    return tip;
  }
  // One round leaves the drum.
  function spend(obj) {
    const on = obj && [...obj.querySelectorAll('.cn-round.on')];
    if (on && on.length) on[on.length - 1].classList.remove('on');
  }
  // A shard boost makes the crystal core flare.
  function flare(obj) {
    const core = obj && obj.querySelector('.cn-core');
    if (!core) return;
    core.classList.remove('flare'); void core.getBBox(); core.classList.add('flare');
  }
  // Back to the resting angle after a volley.
  function restPose(obj) {
    const barrel = obj.querySelector('.cn-barrel'); if (!barrel) return;
    const from = Number(obj.dataset.aim) || REST;
    obj.dataset.aim = REST;
    tween(500, e => barrel.setAttribute('transform', `rotate(${(from + (REST - from) * e).toFixed(2)} ${PIVOT[0]} ${PIVOT[1]})`));
  }

  // A crate flies from the Shop to whoever bought something.
  function crate(fromEl, toEl) {
    if (!fromEl || !toEl || off() || reduced()) return;
    const a = centre(fromEl), b = centre(toEl);
    const box = document.createElement('div');
    box.className = 'fx-crate';
    document.body.append(box);
    box.animate([
      { transform: `translate(${a.x - 14}px, ${a.y - 14}px) scale(.6) rotate(0deg)`, opacity: 0 },
      { transform: `translate(${(a.x + b.x) / 2 - 14}px, ${Math.min(a.y, b.y) - 90}px) scale(1.2) rotate(200deg)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${b.x - 14}px, ${b.y - 14}px) scale(.9) rotate(360deg)`, opacity: 1 }],
      { duration: (fast() ? 450 : 850), easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'forwards' }).onfinish = () => { box.remove(); if (window.Anim) Anim.burst(toEl, '#dbb764'); };
  }

  // ---------- The Star Cannon in real 3D, for the tilted table ----------
  // Built from flat panels with CSS 3D, so it sits on the tabletop in true
  // perspective: a round plinth on the platform, and a turret that swivels
  // around the table (yaw) and raises its barrel (pitch). Barrel along +x.
  const face = (w, hgt, t, cls) => `<i class="c3-face ${cls}" style="width:${w}px;height:${hgt}px;transform:${t}"></i>`;
  // A box from x0 to x1, half-thickness r, centred on the barrel's axis.
  function box(x0, x1, r, cls, opts = {}) {
    const L = x1 - x0, d = 2 * r;
    let s = face(L, d, `translate3d(${x0}px,${-r}px,${r}px)`, cls + ' top')
      + face(L, d, `translate3d(${x0}px,${r}px,${-r}px) rotateX(90deg)`, cls + ' side')
      + face(L, d, `translate3d(${x0}px,${-r}px,${-r}px) rotateX(90deg)`, cls + ' side')
      + face(L, d, `translate3d(${x0}px,${-r}px,${-r}px)`, cls + ' under');
    if (opts.ends) s += face(d, d, `translate3d(${x1}px,${-r}px,${-r}px) rotateY(-90deg)`, cls + ' end') + face(d, d, `translate3d(${x0}px,${-r}px,${-r}px) rotateY(-90deg)`, cls + ' end');
    return s;
  }
  function cannon3d({ rounds = 0, extra = 0 } = {}) {
    const el = document.createElement('div');
    el.className = 'forge-object cannon c3';
    el.setAttribute('aria-hidden', 'true');
    let discs = '';
    for (let z = 0; z <= 24; z += 2) discs += `<i class="c3-disc${z % 8 === 4 ? ' band' : ''}" style="transform:translateZ(${z}px)"></i>`;
    let dots = '';
    for (let i = 0; i < SLOTS; i++) dots += `<b class="c3-round${i < rounds ? ' on' : ''}"></b>`;
    el.innerHTML = `<i class="c3-shadow"></i>${discs}<i class="c3-disc top" style="transform:translateZ(26px)"></i>
      <div class="c3-yaw"><i class="c3-face c3-plate" style="width:40px;height:30px;transform:translate3d(-20px,12px,0) rotateX(90deg)"></i>
        <i class="c3-face c3-plate" style="width:40px;height:30px;transform:translate3d(-20px,-12px,0) rotateX(90deg)"></i>
        <div class="c3-pitch"><div class="c3-recoil">
          ${box(-34, 92, 11, 'c3-barrel', { ends: true })}
          ${box(-58, -34, 15, 'c3-drum', { ends: true })}
          <div class="c3-rounds" style="transform:translate3d(-56px,-12px,15.5px)">${dots}</div>
          ${[10, 32, 54].map(x => box(x, x + 9, 13.5, 'c3-coil')).join('')}
          <i class="c3-face c3-core" style="width:16px;height:16px;transform:translate3d(-10px,-8px,11.6px) rotateZ(45deg)"></i>
          <i class="c3-face c3-crown" style="width:44px;height:44px;transform:translate3d(92px,-22px,-22px) rotateY(-90deg)"></i>
          <i class="c3-face c3-crown flat" style="width:40px;height:40px;transform:translate3d(70px,-20px,11.8px)"></i>
          <i class="c3-face c3-band" style="width:10px;height:22px;transform:translate3d(-30px,-11px,11.7px)"></i>
          <i class="c3-face c3-orb" style="width:34px;height:34px;transform:translate3d(97px,-17px,-17px) rotateY(-90deg)"></i>
          <i class="c3-face c3-flash" style="width:90px;height:90px;transform:translate3d(100px,-45px,-45px) rotateY(-90deg)"></i>
          <i class="c3-tip" style="transform:translate3d(104px,-1px,-1px)"></i>
        </div></div>
      </div>${extra > 0 ? `<span class="fo-more">+${extra}</span>` : ''}`;
    setPose(el, REST_YAW, REST_PITCH, true);
    return el;
  }
  const REST_YAW = 150, REST_PITCH = -18;
  function setPose(el, yaw, pitch, instant) {
    const prev = Number(el.dataset.yaw);
    // Turn the short way round.
    if (!isNaN(prev)) yaw = prev + ((((yaw - prev) % 360) + 540) % 360 - 180);
    el.dataset.yaw = yaw; el.dataset.pitch = pitch;
    if (instant) el.classList.add('instant');
    el.style.setProperty('--yaw', yaw + 'deg');
    el.style.setProperty('--pitch', pitch + 'deg');
    if (instant) requestAnimationFrame(() => el.classList.remove('instant'));
  }
  // Swivel to face a point on the table (dx, dy from the Forge's centre).
  function aim3d(el, dx, dy) {
    setPose(el, Math.atan2(dy, dx) * 180 / Math.PI, -26);
    return wait((fast() ? 300 : 620));
  }
  // Charge, recoil and flash. Resolves with the muzzle tip.
  async function fire3d(el) {
    const k = fast() ? 0.5 : 1;
    el.classList.add('charging');
    if (window.Sound) Sound.play('cannon_charge');
    const coils = [...el.querySelectorAll('.c3-coil')];
    const rings = [[], [], []];
    coils.forEach((c, i) => rings[Math.floor(i / 4)] && rings[Math.floor(i / 4)].push(c));
    for (const r of rings) { r.forEach(c => c.classList.add('lit')); await wait(150 * k); }
    await wait(180 * k);
    el.classList.remove('charging');
    el.classList.add('firing');
    if (window.Sound) Sound.play('cannon');
    el.style.setProperty('--recoil', '-16px');
    setTimeout(() => { el.style.setProperty('--recoil', '0px'); }, 90);
    setTimeout(() => { el.classList.remove('firing'); coils.forEach(c => c.classList.remove('lit')); }, 380 * k);
    return el.querySelector('.c3-tip');
  }
  function spend3d(el) { const on = el && [...el.querySelectorAll('.c3-round.on')]; if (on && on.length) on[on.length - 1].classList.remove('on'); }
  function flare3d(el) { const c = el && el.querySelector('.c3-core'); if (!c) return; c.classList.remove('flare'); void c.offsetWidth; c.classList.add('flare'); }
  function rest3d(el) { if (el) setPose(el, REST_YAW, REST_PITCH); }
  // Steam puffs from the drum after a volley.
  function vent(el) {
    if (!el || off() || reduced()) return;
    const drum = el.querySelector('.c3-drum.top');
    if (!drum) return;
    const r = drum.getBoundingClientRect();
    for (let i = 0; i < 8; i++) {
      const p = document.createElement('i');
      p.className = 'fx-steam';
      document.body.append(p);
      const x = r.left + r.width * Math.random(), y = r.top + r.height / 2;
      p.animate([{ transform: `translate(${x}px, ${y}px) scale(.4)`, opacity: .7 }, { transform: `translate(${x + (Math.random() - 0.5) * 30}px, ${y - 40 - Math.random() * 30}px) scale(1.6)`, opacity: 0 }],
        { duration: 900 + Math.random() * 500, delay: i * 60, easing: 'ease-out', fill: 'both' }).onfinish = () => p.remove();
    }
  }

  return { cannon, shop, aim, fire, spend, flare, restPose, crate, cannon3d, aim3d, fire3d, spend3d, flare3d, rest3d, vent };
})();
