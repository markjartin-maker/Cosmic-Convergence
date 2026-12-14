// Sounds for table moments. Each moment has a built-in space-style sound,
// made in code with the Web Audio API (no files), and admins can replace
// any of them with their own file in Editors → Sounds. Each player sets
// the volume or mutes sound for themselves in the table's Tools.
window.Sound = (() => {
  const { h } = U;
  const SLOTS = [
    ['play', 'A card is played'], ['attack', 'A unit attacks'], ['hit_small', 'Small hit'], ['hit', 'Hit'], ['hit_big', 'Big hit'],
    ['block', 'Shield block (crystals)'], ['nova', 'Nova'], ['signature', 'Signature Nova'], ['reveal', 'Hidden card revealed'],
    ['trap', 'Trap springs'], ['parry', 'Parry'], ['defeat', 'Unit defeated'], ['pilot_down', 'Pilot down'], ['cannon_charge', 'Star Cannon charges'], ['cannon', 'Star Cannon fires'],
    ['turn', 'Your turn'], ['combo', 'Combo grows'], ['buy', 'Shop purchase'], ['modifier', 'Round modifier'], ['forge', 'The Forge changes'], ['win', 'You win'], ['lose', 'Match lost'],
  ];
  const KEY = 'g2-sound';
  let prefs = { volume: 0.6, muted: false };
  try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { /* private mode */ }
  const savePrefs = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ } };
  let custom = {};
  const setCustom = map => { custom = map && typeof map === 'object' ? { ...map } : {}; };

  let ctx = null, master = null, noiseBuf = null;
  function audio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    master.gain.value = prefs.volume * 0.5;
    return ctx;
  }
  // Browsers only allow sound after the player has clicked or tapped once.
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, () => { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); }, { passive: true }));

  // A tone: frequency (optionally sliding), length, wave shape, loudness, start delay.
  function tone(f, dur, type = 'sine', gain = 0.3, to = null, delay = 0) {
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.02, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  // A burst of filtered noise (whooshes, impacts, shatters).
  function noise(dur, freq = 1200, gain = 0.25, type = 'bandpass', to = null, delay = 0) {
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = 0.9;
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }
  const chime = (notes, gap = 0.05, dur = 0.5, gain = 0.16, type = 'sine') => notes.forEach((n, i) => tone(n, dur, type, gain, null, i * gap));

  const SYNTH = {
    play: () => { noise(0.18, 900, 0.12, 'bandpass', 2400); tone(660, 0.14, 'sine', 0.12, 990, 0.06); },
    attack: () => noise(0.22, 400, 0.2, 'bandpass', 1800),
    hit_small: () => { tone(260, 0.09, 'triangle', 0.18, 160); noise(0.07, 2200, 0.1); },
    hit: () => { tone(150, 0.22, 'sine', 0.35, 60); noise(0.16, 700, 0.22, 'lowpass'); },
    hit_big: () => { tone(95, 0.6, 'sine', 0.5, 32); noise(0.5, 900, 0.35, 'lowpass', 120); tone(190, 0.3, 'sawtooth', 0.08, 60); },
    block: () => { chime([1318, 1760, 2093, 2637, 1975], 0.045, 0.6, 0.1, 'triangle'); noise(0.3, 6000, 0.06, 'highpass'); },
    nova: () => { tone(220, 0.6, 'sawtooth', 0.09, 880); chime([880, 1318], 0.12, 0.6, 0.12); },
    signature: () => { tone(110, 1.3, 'sawtooth', 0.1, 880); chime([523, 659, 784, 988, 1318], 0.11, 1.1, 0.11); tone(70, 0.9, 'sine', 0.45, 35, 0.9); noise(0.8, 600, 0.25, 'lowpass', 90, 0.9); },
    reveal: () => { noise(0.25, 500, 0.12, 'bandpass', 3000); tone(990, 0.3, 'sine', 0.12, null, 0.15); },
    trap: () => { tone(320, 0.08, 'square', 0.15, 120); noise(0.12, 4000, 0.2, 'highpass'); tone(200, 0.1, 'square', 0.12, 90, 0.08); },
    parry: () => { tone(1200, 0.5, 'triangle', 0.12, 1500); tone(1800, 0.4, 'sine', 0.08, null, 0.05); },
    defeat: () => { noise(0.35, 5000, 0.18, 'highpass'); chime([880, 660, 440], 0.05, 0.25, 0.08, 'triangle'); },
    pilot_down: () => { tone(70, 1.2, 'sine', 0.55, 28); noise(1.1, 500, 0.4, 'lowpass', 60); tone(140, 0.6, 'sawtooth', 0.07, 40, 0.1); },
    // A railgun: a rising electric whine, then a sharp crack, a metal ping,
    // a deep thump and a fading zing.
    cannon_charge: () => { tone(320, 0.62, 'sawtooth', 0.05, 2600); tone(640, 0.62, 'sine', 0.06, 5200); noise(0.6, 2000, 0.05, 'bandpass', 9000); },
    cannon: () => {
      noise(0.05, 7000, 0.45, 'highpass');
      tone(2400, 0.09, 'square', 0.12, 700);
      tone(130, 0.32, 'sine', 0.5, 38);
      tone(3600, 0.45, 'sawtooth', 0.045, 180, 0.03);
      noise(0.35, 1800, 0.12, 'bandpass', 300, 0.04);
    },
    turn: () => chime([523, 784], 0.12, 0.45, 0.14),
    // An electric zap that climbs higher with every card in the chain.
    combo: (o = {}) => { const lv = Math.min(10, o.level || 1), f = 330 * Math.pow(1.122, lv); tone(f, 0.14, 'square', 0.06, f * 1.6); tone(f * 2, 0.22, 'sine', 0.08, null, 0.04); noise(0.12, 5000, 0.08, 'highpass'); },
    buy: () => chime([1568, 2093], 0.07, 0.35, 0.12, 'triangle'),
    modifier: () => chime([392, 494, 587, 740], 0.06, 0.9, 0.08, 'triangle'),
    forge: () => { tone(110, 0.9, 'sawtooth', 0.06, 220); chime([440, 660], 0.2, 0.6, 0.08); },
    win: () => chime([523, 659, 784, 1046, 1318], 0.12, 0.7, 0.14, 'triangle'),
    lose: () => chime([392, 311, 262], 0.22, 0.7, 0.12, 'sine'),
  };

  const last = {};
  function play(name, opts) {
    if (prefs.muted || prefs.volume <= 0) return;
    const now = performance.now();
    if (last[name] && now - last[name] < 70) return;
    last[name] = now;
    if (custom[name]) {
      try { const a = new Audio(custom[name]); a.volume = Math.min(1, prefs.volume); a.play().catch(() => {}); } catch (e) { /* ignore */ }
      return;
    }
    if (!SYNTH[name] || !audio()) return;
    try { SYNTH[name](opts); } catch (e) { /* ignore */ }
  }
  // Plays a slot even if it has a custom file, for the editor's "Play" button.
  function test(name, url) {
    if (url) { const a = new Audio(url); a.volume = Math.min(1, prefs.volume || 0.6); a.play().catch(() => {}); return; }
    const was = prefs.muted; prefs.muted = false; const c = custom[name]; delete custom[name];
    play(name); if (c) custom[name] = c; prefs.muted = was;
  }

  const setVolume = v => { prefs.volume = Math.max(0, Math.min(1, Number(v) || 0)); savePrefs(); if (master) master.gain.value = prefs.volume * 0.5; };
  const setMuted = m => { prefs.muted = !!m; savePrefs(); };
  const isMuted = () => prefs.muted;

  // Volume and mute, for the table's Tools tab.
  function controls() {
    return h('div', { class: 'sound-controls' },
      h('h3', null, 'Sound'),
      h('div', { class: 'tool-row' },
        h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: prefs.muted, on: { change: e => setMuted(e.target.checked) } }), 'Mute'),
        h('label', { class: 'volume' }, h('span', null, 'Volume'),
          h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: prefs.volume, 'aria-label': 'Sound volume', on: { input: e => setVolume(e.target.value), change: () => play('turn') } }))));
  }

  return { SLOTS, play, test, setCustom, setVolume, setMuted, isMuted, controls, has: name => !!SYNTH[name] };
})();
