// The Requests page: one shared text box where friends list the cards
// they'd like automated, one per line ("[Card name]: what it should do").
// Everyone can edit it. Saving checks that nobody else saved in the
// meantime, so two friends never silently overwrite each other.
window.RequestsView = (() => {
  const h = U.h;
  const S = () => App.state;
  const NOTE = 'automation_requests';
  const POLL_MS = 15000;

  // "[Name]: text" lines → [{ name, text }]
  const parse = body => String(body || '').split('\n')
    .map(line => line.match(/^\s*\[([^\]]+)\]\s*:?\s*(.*)$/))
    .filter(Boolean).map(m => ({ name: m[1].trim(), text: m[2].trim() }));

  const ago = iso => {
    if (!iso) return '';
    const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return new Date(iso).toLocaleDateString();
  };

  async function render(el) {
    const backend = S().backend;
    let note = { body: '', version: 0 };
    let saved = '';   // the text as last loaded or saved
    let busy = false;

    const area = h('textarea', { class: 'req-text', rows: 18, spellcheck: 'true', 'aria-label': 'Automation requests',
      placeholder: '[Nebula Scout]: When it is revealed, draw a card.\n[Ion Drone]: When played, +10% Battle Bar.' });
    const status = h('p', { class: 'hint req-status', role: 'status' });
    const summary = h('div', { class: 'req-summary' });
    const saveBtn = h('button', { class: 'btn primary', on: { click: () => save() } }, 'Save');
    const dirty = () => area.value !== saved;

    // Add "[Card name]: " for a card in the library.
    const library = S().cards.slice().sort((a, b) => a.name.localeCompare(b.name));
    const pick = h('select', { 'aria-label': 'Card to add' },
      h('option', { value: '' }, 'Choose a card…'),
      library.map(c => h('option', { value: c.name }, `${c.name}${Auto.has(c) ? ' (already automated)' : ''}`)));
    function addLine() {
      if (!pick.value) { U.toast('Choose a card first.'); return; }
      const v = area.value.replace(/\s+$/, '');
      area.value = (v ? v + '\n' : '') + `[${pick.value}]: `;
      area.focus();
      area.setSelectionRange(area.value.length, area.value.length);
      pick.value = '';
      refresh();
    }

    function refresh() {
      saveBtn.disabled = busy || !dirty();
      status.textContent = busy ? 'Saving…'
        : dirty() ? 'Unsaved changes. Press Save (or Ctrl+S) so everyone sees them.'
        : note.version ? `Saved${note.updated_name ? ` by ${note.updated_name}` : ''} ${ago(note.updated_at)}.` : 'Nothing saved yet.';
      const lines = parse(area.value);
      const byName = new Map(library.map(c => [c.name.toLowerCase(), c]));
      const missing = lines.filter(l => !byName.has(l.name.toLowerCase()));
      const done = lines.filter(l => { const c = byName.get(l.name.toLowerCase()); return c && Auto.has(c); });
      const names = list => [...new Set(list.map(l => l.name))].join(', ');
      summary.replaceChildren(
        lines.length ? h('span', null, `${lines.length} card${lines.length === 1 ? '' : 's'} listed`) : h('span', null, 'No cards listed yet.'),
        done.length ? h('span', { class: 'req-chip' }, `Already automated: ${names(done)}`) : null,
        missing.length ? h('span', { class: 'req-chip warn' }, `Not in the library (check the spelling): ${names(missing)}`) : null);
    }

    function show(n) {
      note = n;
      saved = n.body || '';
      area.value = saved;
      refresh();
    }

    async function save(force) {
      if (busy || (!dirty() && !force)) return;
      busy = true; refresh();
      try {
        const r = await backend.saveNote(NOTE, area.value, note.version);
        if (r.conflict) { busy = false; await resolve(r.note); return; }
        note = r.note; saved = note.body;
        U.toast('Requests saved', 'good');
      } catch (e) { U.toast(e.message, 'error'); }
      busy = false; refresh();
    }

    // Someone saved while you were typing: keep both, keep yours, or keep theirs.
    async function resolve(theirs) {
      const mine = area.value;
      const theirLines = new Set(String(theirs.body || '').split('\n').map(x => x.trim()));
      const extra = mine.split('\n').filter(x => x.trim() && !theirLines.has(x.trim()));
      const both = [String(theirs.body || '').replace(/\s+$/, ''), ...extra].filter(Boolean).join('\n');
      const m = U.modal('Someone else saved first', h('div', { class: 'stack' },
        h('p', null, `${theirs.updated_name || 'A friend'} saved the requests ${ago(theirs.updated_at)}, while you were editing.`),
        h('div', { class: 'row wrap end' },
          h('button', { class: 'btn primary', on: { click: () => { m.close(); note = theirs; saved = theirs.body; area.value = both; save(true); } } }, 'Keep both'),
          h('button', { class: 'btn', on: { click: () => { m.close(); note = theirs; saved = theirs.body; area.value = mine; save(true); } } }, 'Replace with mine'),
          h('button', { class: 'btn ghost', on: { click: () => { m.close(); show(theirs); } } }, 'Use theirs'))));
    }

    async function copyAll() {
      const text = area.value.trim();
      if (!text) { U.toast('There is nothing to copy yet.'); return; }
      try { await navigator.clipboard.writeText(text); U.toast('Copied. Paste it to Claude to get these cards automated.', 'good'); }
      catch (e) { area.select(); U.toast('Press Ctrl+C (or ⌘C) to copy the selected text.'); }
    }

    area.addEventListener('input', refresh);
    area.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } });

    el.append(h('section', { class: 'page req-page' },
      h('div', { class: 'page-head' },
        h('div', null, h('h1', null, 'Requests'), h('p', { class: 'muted' }, 'Cards you would like the table to play for you.'))),
      h('div', { class: 'req-how' },
        h('p', null, 'Write one card per line: the card name in square brackets, a colon, then what it should do. For example:'),
        h('pre', { class: 'req-example' }, '[Mistwalker]: When revealed, an enemy unit gets -3 Strength this turn.\n[Arc Runner]: Moving me doesn\'t exhaust me.'),
        h('p', { class: 'hint' }, 'Everyone in the group can add to this and edit it. When the list is ready, press Copy all and send it to Claude.')),
      h('div', { class: 'row wrap req-add' }, pick, h('button', { class: 'btn', on: { click: addLine } }, 'Add this card')),
      area,
      summary,
      h('div', { class: 'row wrap req-foot' }, saveBtn, h('button', { class: 'btn', on: { click: copyAll } }, 'Copy all'), status)));

    App.onLeave(dirty, 'Leave without saving your requests?');
    try { show(await backend.getNote(NOTE)); }
    catch (e) { status.textContent = e.message; status.classList.add('error'); saveBtn.disabled = true; return; }

    // Pick up friends' saves while you're not editing.
    const timer = setInterval(async () => {
      if (busy || dirty() || document.hidden) { refresh(); return; }
      try { const n = await backend.getNote(NOTE); if (n.version !== note.version) show(n); else refresh(); } catch (e) { /* try again next time */ }
    }, POLL_MS);
    App.onCleanup(() => clearInterval(timer));
  }

  return { render, parse };
})();
