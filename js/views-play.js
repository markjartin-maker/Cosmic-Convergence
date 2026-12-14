// Play: open a room for 2–4 players, join friends' rooms, and resume
// your matches. A room starts when the host presses Start.
window.PlayViews = (() => {
  const { h } = U;
  const S = () => App.state;

  async function render(el) {
    const wrap = h('section', { class: 'page play' });
    el.append(wrap);
    let myDecks = [], known = null;
    try { myDecks = (await S().backend.listDecks()).filter(d => d.owner === S().me.id); }
    catch (e) { U.toast(e.message, 'error'); }
    const ready = d => Decks.check(d, S().cards, S().config).ok;

    const roomsEl = h('div', { class: 'room-list' });
    const matchesEl = h('div', { class: 'match-list' });
    wrap.append(
      h('div', { class: 'page-head' }, h('h1', null, 'Play'),
        h('button', { class: 'btn primary', on: { click: newRoom } }, 'New match')),
      h('h2', null, 'Your matches'), matchesEl,
      h('h2', null, 'Open rooms'), roomsEl);

    async function paint() {
      if (!document.body.contains(wrap)) return;
      let rooms = [], matches = [];
      try { [rooms, matches] = await Promise.all([S().backend.listRooms(), S().backend.listMatches()]); }
      catch (e) { U.toast(e.message, 'error'); return; }
      // A room you were in just started: jump into the match.
      if (known) {
        const fresh = matches.find(m => !known.has(m.id) && m.status !== 'over');
        if (fresh) { App.go('match', fresh.id); return; }
      }
      known = new Set(matches.map(m => m.id));
      matchesEl.replaceChildren(...(matches.length ? matches.map(matchRow) : [h('p', { class: 'hint' }, 'No matches yet. Open a room, or join one below.')]));
      roomsEl.replaceChildren(...(rooms.length ? rooms.map(roomRow) : [h('p', { class: 'hint' }, 'No open rooms right now. Press New match to open one.')]));
    }

    function matchRow(m) {
      const ps = m.pstate || {};
      const names = (m.players || []).map(p => (ps[p] ? ps[p].name : 'Player') + (ps[p] && ps[p].out ? ' (out)' : '')).join(', ');
      const turnName = ps[m.turn] ? ps[m.turn].name : '';
      const status = m.status === 'over' ? (m.winner && ps[m.winner] ? `${ps[m.winner].name} won` : 'Over')
        : m.status === 'mulligan' ? 'Choosing starting hands'
        : m.turn === S().me.id ? `Round ${m.round}: your turn` : `Round ${m.round}: ${turnName}'s turn`;
      return h('article', { class: 'match-row' + (m.turn === S().me.id && m.status === 'playing' ? ' your-turn' : '') },
        h('div', null, h('strong', null, names), h('p', { class: 'hint' }, status, ' · ', U.timeAgo(m.updated_at))),
        h('button', { class: 'btn ' + (m.status === 'over' ? 'ghost' : 'primary') + ' sm', on: { click: () => App.go('match', m.id) } }, m.status === 'over' ? 'Look' : 'Open'));
    }

    function roomRow(r) {
      const me = S().me.id;
      const seated = r.seats.some(s => s.user === me);
      const host = r.host === me;
      const hostName = (r.seats.find(s => s.user === r.host) || { name: 'Someone' }).name;
      return h('article', { class: 'room-row' + (seated ? ' mine' : '') },
        h('div', { class: 'room-text' },
          h('strong', null, host ? 'Your room' : `${hostName}'s room`),
          h('p', { class: 'hint' }, `${r.seats.length} of ${r.size} seats · ${{ 2: '1v1', 3: 'Free-for-all, 3 players', 4: 'Free-for-all, 4 players' }[r.size]}`),
          h('div', { class: 'seat-chips' }, Array.from({ length: r.size }, (_, i) => r.seats[i]
            ? h('span', { class: 'seat-chip' + (r.seats[i].user === me ? ' me' : '') }, r.seats[i].name)
            : h('span', { class: 'seat-chip empty' }, 'Open seat')))),
        h('div', { class: 'row wrap' },
          host ? h('button', { class: 'btn primary sm', on: { click: () => start(r) }, title: r.seats.length < 2 ? 'Waiting for at least one more player' : '' }, r.seats.length < r.size ? `Start with ${r.seats.length}` : 'Start') : null,
          !seated && r.seats.length < r.size ? h('button', { class: 'btn primary sm', on: { click: () => join(r) } }, 'Join') : null,
          seated ? h('button', { class: 'btn ghost sm', on: { click: () => leave(r) } }, host ? 'Close room' : 'Leave') : null));
    }

    function deckPicker(onPick, title) {
      if (!myDecks.length) {
        U.modal(title, h('div', { class: 'stack' }, h('p', null, 'You need a deck first.'),
          h('div', { class: 'row end' }, h('button', { class: 'btn primary', on: { click: () => { document.querySelector('.modal-backdrop').remove(); App.go('decks'); } } }, 'Build a deck'))));
        return;
      }
      let size = 2;
      const sel = h('select', { id: 'room-deck' }, myDecks.map(d => h('option', { value: d.id }, d.name + (ready(d) ? '' : ' (not finished)'))));
      const sizeSeg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Players' });
      const paintSize = () => sizeSeg.replaceChildren(...[2, 3, 4].map(n => h('button', { type: 'button', role: 'radio', 'aria-checked': String(size === n), class: 'seg-btn' + (size === n ? ' on' : ''),
        on: { click: () => { size = n; paintSize(); } } }, n === 2 ? '1v1' : `${n} players`)));
      paintSize();
      const m = U.modal(title, h('form', { class: 'stack', on: { submit: e => { e.preventDefault(); m.close(); onPick(sel.value, size); } } },
        onPick.length > 1 ? h('div', { class: 'field' }, h('span', { class: 'label' }, 'Players'), sizeSeg) : null,
        h('div', { class: 'field' }, h('label', { for: 'room-deck' }, 'Your deck'), sel,
          h('p', { class: 'hint' }, 'Unfinished decks can still play: the table is a sandbox.')),
        h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'submit' }, onPick.length > 1 ? 'Open room' : 'Join'))));
    }

    function newRoom() {
      deckPicker(async (deckId, size) => {
        try { await S().backend.createRoom(size, deckId); U.toast('Room open. Friends can join from their Play tab.', 'good'); paint(); }
        catch (e) { U.toast(e.message, 'error'); }
      }, 'New match');
    }
    function join(r) {
      deckPicker(async deckId => {
        try { await S().backend.joinRoom(r.id, deckId); paint(); } catch (e) { U.toast(e.message, 'error'); }
      }, 'Join the room');
    }
    async function leave(r) {
      try { await S().backend.leaveRoom(r.id); paint(); } catch (e) { U.toast(e.message, 'error'); }
    }
    async function start(r) {
      if (r.seats.length < 2) { U.toast('Wait for at least one more player.', 'error'); return; }
      try {
        const config = { ...S().config, shared: Decks.sharedConfig(S().cards, S().config) };
        const id = await S().backend.startRoom(r.id, config);
        App.go('match', id);
      } catch (e) { U.toast(e.message, 'error'); }
    }

    await paint();
    const unwatch = S().backend.watchRooms(() => paint());
    const poll = setInterval(paint, 20000);
    App.onCleanup(() => { unwatch(); clearInterval(poll); });
  }

  return { render };
})();
