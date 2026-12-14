// App shell: login, navigation, shared data, and the Home screen.
window.App = (() => {
  const { h } = U;
  const app = {
    backend: null,
    me: null,
    view: 'home',
    cards: [],
    saved: {},                         // raw g2_config rows
    config: Data.resolve({}),          // saved settings on top of defaults
    cardBack: null,                    // { url } or null for the built-in back
    leave: null,                       // { dirty(), question } while a screen has unsaved work
    cleanup: [],                       // stop live updates when leaving a screen
  };
  function onCleanup(fn) { app.cleanup.push(fn); }
  window.addEventListener('beforeunload', e => { if (app.leave && app.leave.dirty()) { e.preventDefault(); e.returnValue = ''; } });
  function onLeave(dirty, question) { app.leave = { dirty, question }; }
  const main = () => document.getElementById('view');

  async function start() {
    const c = window.CONFIG;
    document.title = c.APP_NAME + ': ' + c.APP_SUBTITLE;
    app.backend = c.SUPABASE_URL && c.SUPABASE_ANON_KEY && window.supabase
      ? new SupabaseBackend(c.SUPABASE_URL, c.SUPABASE_ANON_KEY)
      : new DemoBackend();
    try { app.me = await app.backend.init(); }
    catch (e) { console.error(e); U.toast('Could not reach the server: ' + e.message, 'error'); }
    renderTopbar();
    if (app.me && app.me.allowed) afterLogin(); else renderAuth();
  }

  // Cards, Editors settings and the card back, used by every screen.
  async function loadData() {
    const b = app.backend;
    const [cards, saved, back, sounds] = await Promise.all([
      b.listCards().catch(e => { U.toast(e.message, 'error'); return []; }),
      b.getConfig().catch(() => ({})),
      b.getSetting('g2_card_back').catch(() => null),
      b.getSetting('g2_sounds').catch(() => null),
    ]);
    app.sounds = sounds && typeof sounds === 'object' ? sounds : {};
    Sound.setCustom(app.sounds);
    app.cards = cards;
    app.saved = saved;
    app.config = Data.resolve(saved);
    app.cardBack = back && back.url ? back : null;
    Cards.setKeywords(app.config.keywords);
  }

  async function afterLogin() {
    await loadData();
    go(app.view === 'auth' ? 'home' : app.view);
  }

  // ---------- top bar ----------
  function renderTopbar() {
    const bar = document.getElementById('topbar');
    const ok = app.me && app.me.allowed;
    const tabs = [['home', 'Home'], ['play', 'Play'], ['cards', 'Cards'], ['decks', 'Decks'], ['requests', 'Requests'], ...(ok && app.me.admin ? [['maker', 'Card maker'], ['editors', 'Editors']] : [])];
    bar.replaceChildren(
      h('button', { class: 'brand', on: { click: () => ok && go('home') }, 'aria-label': 'Home' },
        h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, h('i'), h('i')),
        h('span', { class: 'brand-name' }, CONFIG.APP_NAME),
        app.backend && app.backend.mode === 'demo' ? h('span', { class: 'pill demo' }, 'Offline demo') : null),
      ok ? h('nav', { class: 'tabs', 'aria-label': 'Sections' }, tabs.map(([id, label]) =>
        h('button', { class: 'tab' + (app.view === id || (id === 'decks' && app.view === 'deck') || (id === 'play' && app.view === 'match') ? ' active' : ''), 'aria-current': app.view === id ? 'page' : null, on: { click: () => go(id) } }, label))) : h('span'),
      app.me ? h('div', { class: 'me-box' },
        h('span', { class: 'me-name' }, app.me.name),
        app.me.admin ? h('span', { class: 'pill' }, 'Admin') : null,
        h('button', { class: 'btn ghost sm', on: { click: signOut } }, 'Sign out')) : h('span'));
  }

  function go(view, arg) {
    if (app.leave && app.leave.dirty()) {
      const q = app.leave.question;
      U.ask(q, 'Leave', true).then(ok => { if (ok) { app.leave = null; go(view, arg); } });
      return;
    }
    app.leave = null;
    app.cleanup.forEach(f => { try { f(); } catch (e) { console.error(e); } });
    app.cleanup = [];
    app.view = view;
    document.body.dataset.view = view;
    renderTopbar();
    const el = main();
    el.replaceChildren();
    window.scrollTo(0, 0);
    if (app.backend.needsSchema) el.append(schemaBanner());
    if (view === 'home') HomeView.render(el);
    else if (view === 'cards') CardViews.renderLibrary(el);
    else if (view === 'maker') CardViews.renderMaker(el, arg);
    else if (view === 'editors') EditorViews.render(el, arg);
    else if (view === 'play') PlayViews.render(el);
    else if (view === 'match') Table.open(el, arg);
    else if (view === 'decks') DeckViews.renderList(el);
    else if (view === 'deck') DeckViews.renderBuilder(el, arg);
    else if (view === 'requests') RequestsView.render(el);
  }

  function schemaBanner() {
    return h('div', { class: 'banner warn', role: 'alert' },
      h('strong', null, 'One setup step left. '),
      `This game's tables aren't in your database yet. In Supabase, open SQL Editor, run ${CONFIG.SCHEMA_FILE}, then reload this page.`);
  }

  // ---------- auth ----------
  function renderAuth() {
    document.body.dataset.view = 'auth';
    const el = main();
    const hero = heroArt();
    if (app.me && !app.me.allowed) {
      el.replaceChildren(h('section', { class: 'auth' }, hero,
        h('div', { class: 'auth-card' },
          h('h1', null, 'Not on the list yet'),
          app.me.email
            ? h('p', null, 'You are signed in as ', h('strong', null, app.me.email), ', but this game is friends only. Ask whoever runs it to add that email to the friends list, then sign in again.')
            : h('p', null, 'Your guest pass is no longer active. Sign out, then ask a friend for a new code.'),
          h('button', { class: 'btn', on: { click: signOut } }, 'Sign out'))));
      return;
    }
    if (app.backend.mode === 'demo') {
      const name = h('input', { id: 'demo-name', value: 'Player 1', maxlength: 32, autocomplete: 'nickname' });
      el.replaceChildren(h('section', { class: 'auth' }, hero,
        h('form', { class: 'auth-card', on: { submit: async e => { e.preventDefault(); app.me = await app.backend.signIn('', '', name.value.trim() || 'Player 1'); afterLogin(); } } },
          h('h1', null, titleEl()),
          h('p', null, 'This is the offline demo. You are an admin, the starter cards are loaded, and nothing is saved: reloading starts over.'),
          h('div', { class: 'field' }, h('label', { for: 'demo-name' }, 'Your name'), name),
          h('button', { class: 'btn primary', type: 'submit' }, 'Start demo'))));
      return;
    }
    let mode = 'in';
    const email = h('input', { id: 'auth-email', type: 'email', autocomplete: 'email', placeholder: 'you@example.com', required: true });
    const pw = h('input', { id: 'auth-pw', type: 'password', autocomplete: 'current-password', minlength: 6, required: true });
    const nm = h('input', { id: 'auth-name', maxlength: 32, autocomplete: 'nickname', placeholder: 'What friends see' });
    const err = h('p', { class: 'form-error', role: 'alert' });
    const nameRow = h('div', { class: 'field' }, h('label', { for: 'auth-name' }, 'Display name'), nm);
    const submit = h('button', { class: 'btn primary', type: 'submit' });
    const blurb = h('p', { class: 'muted' });
    const swap = h('button', { class: 'linkish', type: 'button', on: { click: () => setMode(mode === 'in' ? 'up' : 'in') } });
    function setMode(m) {
      mode = m;
      err.textContent = '';
      nameRow.hidden = mode === 'in';
      submit.textContent = mode === 'in' ? 'Sign in' : 'Create account';
      blurb.textContent = mode === 'in' ? 'Same account as Uma TCG. Friends only.' : 'Use the email that is on the friends list.';
      swap.textContent = mode === 'in' ? 'Create an account' : 'Have an account? Sign in';
      pw.autocomplete = mode === 'in' ? 'current-password' : 'new-password';
    }
    const form = h('form', { class: 'auth-card', on: { submit: async e => {
      e.preventDefault();
      err.textContent = '';
      submit.disabled = true;
      try {
        if (mode === 'in') app.me = await app.backend.signIn(email.value.trim(), pw.value);
        else {
          const r = await app.backend.signUp(email.value.trim(), pw.value, nm.value.trim() || email.value.split('@')[0]);
          if (r.needsConfirm) { err.textContent = 'Check your email to confirm the account, then sign in.'; submit.disabled = false; return; }
          app.me = r;
        }
        renderTopbar();
        if (app.me.allowed) afterLogin(); else renderAuth();
      } catch (e2) { err.textContent = e2.message; }
      submit.disabled = false;
    } } },
      h('h1', null, titleEl()), blurb,
      h('div', { class: 'field' }, h('label', { for: 'auth-email' }, 'Email'), email),
      h('div', { class: 'field' }, h('label', { for: 'auth-pw' }, 'Password'), pw),
      nameRow, err, submit, h('div', { class: 'auth-links' }, swap));
    el.replaceChildren(h('section', { class: 'auth' }, hero, form));
    setMode('in');
  }

  async function signOut() {
    await app.backend.signOut();
    app.me = null;
    app.view = 'home';
    renderTopbar();
    renderAuth();
  }

  // ---------- the title and the two worlds ----------
  const titleEl = () => h('span', { class: 'title' },
    h('span', { class: 'title-main' }, 'Cosmic Convergence'),
    h('span', { class: 'title-sub' }, 'Worlds Collide'));

  // Two planets drift together and flare where they meet. Plays once.
  function heroArt() {
    return h('div', { class: 'worlds', 'aria-hidden': 'true' },
      h('div', { class: 'stars' }),
      h('div', { class: 'world world-a' }),
      h('div', { class: 'world world-b' }),
      h('div', { class: 'flare' }));
  }

  // ---------- Home ----------
  function renderHome(el) {
    const n = t => app.cards.filter(c => c.card_type === t).length;
    const total = app.cards.length;
    const admin = app.me.admin;
    const row = (title, state, text, action) => h('li', { class: 'road-item ' + state },
      h('span', { class: 'road-dot', 'aria-hidden': 'true' }),
      h('div', { class: 'road-text' },
        h('h3', null, title, state === 'next' ? h('span', { class: 'pill soft' }, 'Next') : state === 'later' ? h('span', { class: 'pill soft' }, 'Later') : null),
        h('p', { class: 'muted' }, text)),
      action || null);

    el.append(h('section', { class: 'home' },
      h('div', { class: 'home-hero' }, heroArt(),
        h('div', { class: 'home-hero-text' },
          h('h1', null, titleEl()),
          h('p', { class: 'lead' }, `Welcome back, ${app.me.name}. Pilots, Astrals and Novas for 2 to 4 friends, fighting over the Forge.`))),
      h('div', { class: 'home-grid' },
        h('div', { class: 'home-col' },
          h('h2', null, 'The library'),
          h('p', { class: 'stat-line' },
            h('strong', null, String(total)), ` card${total === 1 ? '' : 's'}: `,
            `${n('pilot')} Pilots, ${n('astral')} Astrals, ${n('spell')} Spells, ${n('nova')} Novas, ${n('artifact')} Artifacts, ${n('shard')} Shards, ${n('token')} Tokens.`),
          total === 0
            ? h('p', null, admin ? `The library is empty. Load the starter set to get ${Starter.CARDS.length} cards to play with.` : 'The library is empty. An admin can load the starter set.')
            : null,
          h('div', { class: 'row wrap' },
            h('button', { class: 'btn primary', on: { click: () => go('play') } }, 'Play'),
            h('button', { class: 'btn', on: { click: () => go('cards') } }, 'Browse cards'),
            h('button', { class: 'btn', on: { click: () => go('decks') } }, 'Build a deck'),
            admin ? h('button', { class: 'btn', on: { click: () => go('maker') } }, 'Make a card') : null,
            admin && total === 0 ? h('button', { class: 'btn', on: { click: () => CardViews.loadStarter() } }, 'Load starter cards') : null)),
        h('div', { class: 'home-col' },
          h('h2', null, 'Building the game'),
          h('ol', { class: 'road' },
            row('Cards and editors', 'done', 'The card library, the card maker with automation, and the Balance, Shop, Keywords, Round modifiers and Shared deck settings.',
              admin ? h('button', { class: 'btn sm', on: { click: () => go('editors') } }, 'Open Editors') : null),
            row('Decks', 'done', 'Pick a Pilot, build 40 cards in its colours and choose 4 Novas.',
              h('button', { class: 'btn sm', on: { click: () => go('decks') } }, 'Open Decks')),
            row('The table', 'done', 'Seats around the Forge, the fanned hand, turns, bars, combat, shields, combo, statuses and the Math panel.',
              h('button', { class: 'btn sm', on: { click: () => go('play') } }, 'Play')),
            row('The Forge', 'next', 'The Shop, the Star Cannon, Hidden slots, shards, Nova draws and round modifiers.'),
            row('Animations and sound', 'later', 'The Star Cannon sequence, shield breaks, combo bursts and more.'))))));
  }

  // Rare and ultimate cards catch the light where the pointer is.
  document.addEventListener('pointermove', e => {
    const c = e.target.closest && e.target.closest('.cc-card.rarity-rare, .cc-card.rarity-ultimate');
    if (holoCard && holoCard !== c) { holoCard.classList.remove('holo-on'); holoCard = null; }
    if (!c || e.pointerType === 'touch') return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
    c.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
    if (!c.classList.contains('holo-on')) c.classList.add('holo-on');
    holoCard = c;
  }, { passive: true });
  let holoCard = null;

  return { start, go, loadData, renderTopbar, onLeave, onCleanup, get state() { return app; } };
})();

window.addEventListener('DOMContentLoaded', () => App.start());
