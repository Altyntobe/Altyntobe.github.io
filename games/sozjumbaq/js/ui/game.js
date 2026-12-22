/**
 * game.js — ойын экраны: торды салу, ұяшық таңдау, әріп енгізу, тексеру, көмек, таймер.
 */
(function (root) {
  'use strict';
  const SJ = (root.SJ = root.SJ || {});
  const { $, el, toast, modal, fmtTime, DIFF_NAMES } = SJ.Fx;
  const Store = SJ.Store;
  const Alphabet = SJ.Alphabet;

  let gs = null;          // GameState
  let meta = null;        // {daily, gameId, label}
  let sel = { k: -1, dir: 0 };
  let cellEls = [];
  let clueEls = [];
  let hl = [];            // ерекшеленген ұяшықтар
  let runStart = 0;
  let running = false;
  let tick = null;
  let saveTimer = null;
  let warnedWrong = false;
  let onFinishCb = null;

  const now = () => (root.performance ? root.performance.now() : Date.now());

  function elapsed() { return gs ? gs.elapsedMs + (running ? now() - runStart : 0) : 0; }
  function startClock() { if (!running && gs && !gs.completed) { running = true; runStart = now(); } }
  function stopClock() { if (running) { gs.elapsedMs += now() - runStart; running = false; } }
  function showTime() { $('#timer').textContent = fmtTime(elapsed()); }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 350);
  }
  function saveNow() {
    if (!gs) return;
    const wasRunning = running;
    stopClock();
    if (wasRunning) startClock();
    if (gs.completed) { Store.clearGame(); return; }
    Store.saveGame({ puzzle: gs.puzzle, state: gs.toJSON(), meta, savedAt: Date.now() });
  }

  // ---------------- Салу ----------------
  function render() {
    const p = gs.puzzle;
    const board = $('#board');
    board.textContent = '';
    board.style.setProperty('--n', p.cols);
    board.style.gridTemplateRows = `repeat(${p.rows}, 1fr)`;
    // Мұғалім тізімінен құрылған тор тікбұрышты болуы мүмкін: ұяшықтар шаршы күйінде қалады
    board.style.aspectRatio = `${p.cols} / ${p.rows}`;
    board.style.width = p.rows > p.cols ? `calc(var(--size) * ${(p.cols / p.rows).toFixed(4)})` : '';
    const starts = new Map();
    p.words.forEach((w) => starts.set(w.r * p.cols + w.c, w.num));
    cellEls = new Array(p.rows * p.cols).fill(null);
    for (let k = 0; k < p.rows * p.cols; k++) {
      const r = Math.floor(k / p.cols);
      const c = k % p.cols;
      if (!gs.isOpen(k)) {
        board.appendChild(el('div', { class: 'cell void', 'aria-hidden': 'true' }));
        continue;
      }
      const num = starts.get(k);
      const cell = el('div', {
        class: 'cell open', role: 'gridcell', 'data-k': k,
        'aria-label': `${r + 1}-жол, ${c + 1}-баған${num ? `, ${num}-сұрақ` : ''}`,
      }, [num ? el('span', { class: 'num', text: num }) : null, el('span', { class: 'ch' })]);
      cell.addEventListener('pointerdown', (e) => { e.preventDefault(); clickCell(k); });
      board.appendChild(cell);
      cellEls[k] = cell;
      paintCell(k);
    }
    renderClues();
    renderMeta();
  }

  function paintCell(k) {
    const cell = cellEls[k];
    if (!cell) return;
    const ch = gs.entries[k];
    cell.querySelector('.ch').textContent = ch ? Alphabet.upper(ch) : '';
    cell.classList.toggle('wrong', !!gs.wrong[k]);
    cell.classList.toggle('revealed', !!gs.revealed[k]);
    cell.classList.toggle('good', gs.completed);
  }

  function renderClues() {
    const p = gs.puzzle;
    const across = $('#cluesAcross');
    const down = $('#cluesDown');
    across.textContent = '';
    down.textContent = '';
    clueEls = [];
    p.words.forEach((w, i) => {
      const li = el('li', { 'data-i': i }, [
        el('b', { text: w.num }),
        el('span', { text: w.clue }),
        el('span', { class: 'len', text: `(${w.len})` }),
      ]);
      li.addEventListener('click', () => { selectWord(i); focusTyper(); });
      (w.dir === 'across' ? across : down).appendChild(li);
      clueEls[i] = li;
      markClue(i);
    });
  }

  function markClue(i) {
    if (clueEls[i] && !gs.completed) clueEls[i].classList.toggle('done', gs.wordDone(i));
  }

  /** Ойын біткенде сұрақтар тізіміне жауаптарды шығару: сөздерді қайталап оқуға ыңғайлы. */
  function showAnswers() {
    gs.puzzle.words.forEach((w, i) => {
      const li = clueEls[i];
      if (!li || li.querySelector('.ans')) return;
      li.classList.remove('done');
      li.classList.add('answered');
      li.insertBefore(el('span', { class: 'ans', text: String(w.answer).toUpperCase() }), li.querySelector('.len'));
    });
    $('#screen-game').classList.add('completed');
  }

  function renderMeta() {
    const p = gs.puzzle;
    const themeName = p.theme && SJ.app.lexicon.themes[p.theme];
    const box = $('#gameMeta');
    box.textContent = '';
    if (meta && meta.daily) box.appendChild(el('span', { class: 'pill', text: `Күннің сөзжұмбағы · ${meta.daily}` }));
    if (meta && meta.room) box.appendChild(el('span', { class: 'pill accent', text: `Сынып ${meta.room} · ${meta.player || ''}` }));
    if (meta && meta.custom) box.appendChild(el('span', { class: 'pill', text: meta.custom }));
    box.appendChild(el('span', { class: 'pill', text: `${p.rows}×${p.cols}` }));
    if (!meta || !meta.custom) box.appendChild(el('span', { class: 'pill', text: DIFF_NAMES[p.difficulty] || p.difficulty }));
    if (themeName) box.appendChild(el('span', { class: 'pill', text: themeName }));
    box.appendChild(el('span', { class: 'pill', text: `${p.words.length} сөз` }));
  }

  // ---------------- Таңдау ----------------
  function wordAt(k, dir) { return k >= 0 ? gs.cellWords[k][dir] : -1; }
  function curWord() { return wordAt(sel.k, sel.dir); }

  function clickCell(k) {
    focusTyper();
    if (!gs || gs.completed) { if (gs) select(k, sel.dir); return; }
    if (k === sel.k && wordAt(k, 1 - sel.dir) >= 0) select(k, 1 - sel.dir);
    else select(k, wordAt(k, sel.dir) >= 0 ? sel.dir : 1 - sel.dir);
    startClock();
  }

  function select(k, dir) {
    if (k < 0 || !gs.isOpen(k)) return;
    if (wordAt(k, dir) < 0) dir = 1 - dir;
    sel = { k, dir };
    for (const h of hl) if (cellEls[h]) cellEls[h].classList.remove('inword', 'cur');
    hl = [];
    const wi = curWord();
    if (wi >= 0) {
      for (const c of gs.cellsOf(wi)) { cellEls[c].classList.add('inword'); hl.push(c); }
    }
    cellEls[k].classList.add('cur');
    hl.push(k);
    clueEls.forEach((li, i) => li.classList.toggle('active', i === wi));
    if (wi >= 0) {
      const w = gs.puzzle.words[wi];
      $('#clueBarNum').textContent = `${w.num} ${w.dir === 'across' ? 'көлд.' : 'тік'}`;
      $('#clueBarText').textContent = `${w.clue} (${w.len})`;
      const li = clueEls[wi];
      if (li && li.scrollIntoView) li.scrollIntoView({ block: 'nearest' });
      showFlag(w.answer);
    }
  }

  /** ⚑ батырмасының күйі: ағымдағы сөздің анықтамасы белгіленген бе. */
  function showFlag(word) {
    const on = !!Store.flags()[word];
    const b = $('#flagClue');
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function selectWord(i) {
    const w = gs.puzzle.words[i];
    const cells = gs.cellsOf(i);
    const firstEmpty = cells.find((c) => !gs.entries[c]);
    select(firstEmpty !== undefined ? firstEmpty : cells[0], w.dir === 'across' ? 0 : 1);
    startClock();
  }

  function stepWord(delta) {
    const n = gs.puzzle.words.length;
    let i = curWord();
    if (i < 0) i = delta > 0 ? -1 : 0;
    selectWord((i + delta + n) % n);
  }

  /** Бағыт бойымен келесі ашық ұяшыққа жылжу (бос ұяшықтардан секіріп өтеді). */
  function move(dr, dc) {
    const p = gs.puzzle;
    let r = Math.floor(sel.k / p.cols);
    let c = sel.k % p.cols;
    for (;;) {
      r += dr; c += dc;
      if (r < 0 || c < 0 || r >= p.rows || c >= p.cols) return;
      const k = r * p.cols + c;
      if (gs.isOpen(k)) { select(k, dr ? 1 : 0); return; }
    }
  }

  // ---------------- Енгізу ----------------
  function input(ch) {
    if (!gs || gs.completed || sel.k < 0) return;
    startClock();
    if (gs.set(sel.k, ch)) paintCell(sel.k);
    const wi = curWord();
    if (wi >= 0) {
      markClue(wi);
      const other = wordAt(sel.k, 1 - sel.dir);
      if (other >= 0) markClue(other);
      // Келесі ұяшыққа өту (сөзді басынан аяғына дейін теруге ыңғайлы: толған қиылыс
      // ұяшықтары да қайта жазылады, сондықтан әріптер орнынан ығыспайды).
      const cells = gs.cellsOf(wi);
      const pos = cells.indexOf(sel.k);
      if (pos + 1 < cells.length) select(cells[pos + 1], sel.dir);
      else if (cells.every((c) => gs.entries[c])) nextOpenWord(wi);
    }
    scheduleSave();
    afterChange();
  }

  /** Сөз толғанда бос ұяшығы бар келесі сөзге өту (тізім ретімен, айналып). */
  function nextOpenWord(wi) {
    const n = gs.puzzle.words.length;
    for (let d = 1; d < n; d++) {
      const j = (wi + d) % n;
      if (gs.cellsOf(j).some((c) => !gs.entries[c])) { selectWord(j); return; }
    }
  }

  function backspace() {
    if (!gs || gs.completed || sel.k < 0) return;
    if (gs.entries[sel.k] && !gs.revealed[sel.k]) {
      gs.set(sel.k, '');
      paintCell(sel.k);
    } else {
      const wi = curWord();
      if (wi >= 0) {
        const cells = gs.cellsOf(wi);
        const pos = cells.indexOf(sel.k);
        if (pos > 0) {
          select(cells[pos - 1], sel.dir);
          if (gs.set(sel.k, '')) paintCell(sel.k);
        }
      }
    }
    const wi = curWord();
    if (wi >= 0) markClue(wi);
    scheduleSave();
  }

  function afterChange() {
    const cells = gs.allCells();
    if (cells.every((k) => gs.entries[k])) {
      if (gs.isSolved()) finish();
      else if (!warnedWrong) { warnedWrong = true; toast('Тор толды, бірақ қате әріптер бар. «Тексеру» көмектеседі.', 3200); }
    }
  }

  function onKeyDown(e) {
    if (!gs || !document.querySelector('#screen-game.active')) return;
    if (!$('#modal').classList.contains('hidden')) return;
    const t = e.target;
    const fromTyper = t && t.id === 'typer';
    if (!fromTyper && t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key;
    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
      e.preventDefault();
      const horiz = key === 'ArrowLeft' || key === 'ArrowRight';
      if ((horiz && sel.dir === 1) || (!horiz && sel.dir === 0)) {
        if (wordAt(sel.k, horiz ? 0 : 1) >= 0) { select(sel.k, horiz ? 0 : 1); return; }
      }
      if (key === 'ArrowLeft') move(0, -1);
      else if (key === 'ArrowRight') move(0, 1);
      else if (key === 'ArrowUp') move(-1, 0);
      else move(1, 0);
      return;
    }
    if (key === 'Home' || key === 'End') {
      e.preventDefault();
      const wi = curWord();
      if (wi >= 0) { const cells = gs.cellsOf(wi); select(key === 'Home' ? cells[0] : cells[cells.length - 1], sel.dir); }
      return;
    }
    if (key === 'Backspace') { e.preventDefault(); backspace(); return; }
    if (key === 'Delete') { e.preventDefault(); if (gs.set(sel.k, '')) paintCell(sel.k); scheduleSave(); return; }
    if (key === ' ') { e.preventDefault(); if (wordAt(sel.k, 1 - sel.dir) >= 0) select(sel.k, 1 - sel.dir); return; }
    if (key === 'Tab' || key === 'Enter') { e.preventDefault(); stepWord(e.shiftKey ? -1 : 1); return; }
    // Әріптерді жасырын өріс «input» оқиғасы арқылы алады (IME, автотолтыру, insertText);
    // өріс фокуста болмаса — осы жерде өңделеді.
    if (key.length === 1 && !fromTyper) {
      const ch = Alphabet.normalize(key);
      if (Alphabet.code(ch) >= 0) { e.preventDefault(); input(ch); }
    }
  }

  function onTyperInput() {
    const t = $('#typer');
    const v = t.value;
    t.value = '';
    for (const raw of v) {
      const ch = Alphabet.normalize(raw);
      if (Alphabet.code(ch) >= 0) input(ch);
    }
  }

  function focusTyper() {
    const t = $('#typer');
    if (t && document.activeElement !== t) t.focus({ preventScroll: true });
  }

  // ---------------- Әрекеттер ----------------
  function action(act) {
    if (!gs) return;
    const wi = curWord();
    switch (act) {
      case 'check-cell':
      case 'check-word':
      case 'check-all': {
        const cells = act === 'check-all' ? gs.allCells() : act === 'check-word' ? (wi >= 0 ? gs.cellsOf(wi) : []) : [sel.k];
        const bad = gs.check(cells.filter((k) => k >= 0));
        cells.forEach(paintCell);
        toast(bad ? `Қате әріптер: ${bad}` : 'Қате табылмады');
        break;
      }
      case 'reveal-cell':
        if (sel.k >= 0) { gs.reveal([sel.k], 'letter'); paintCell(sel.k); }
        break;
      case 'reveal-word':
        if (wi >= 0) { gs.reveal(gs.cellsOf(wi), 'word'); gs.cellsOf(wi).forEach(paintCell); }
        break;
      case 'reveal-all':
        modal('Шешімді көрсету', 'Барлық жауап ашылады, ойын ұпайсыз аяқталады. Жалғастырасыз ба?', [
          { label: 'Бас тарту' },
          { label: 'Көрсету', primary: true, onClick: () => {
            stopClock();
            gs.reveal(gs.allCells(), 'word');
            gs.completed = true;
            gs.allCells().forEach(paintCell);
            Store.clearGame();
            learnFrom();
            showAnswers();
          } },
        ]);
        return;
      case 'clear':
        modal('Торды тазалау', 'Енгізілген барлық әріп өшіріледі (ашылған әріптер қалады).', [
          { label: 'Бас тарту' },
          { label: 'Тазалау', primary: true, onClick: () => {
            gs.allCells().forEach((k) => { if (!gs.revealed[k]) gs.set(k, ''); paintCell(k); });
            renderClues();
            scheduleSave();
          } },
        ]);
        return;
      case 'keyboard': {
        const on = !document.documentElement.classList.contains('kbd-on');
        document.documentElement.classList.toggle('kbd-on', on);
        Store.saveSettings({ kbd: on });
        toast(on ? 'Экрандағы пернетақта қосылды' : 'Экрандағы пернетақта жасырылды');
        return;
      }
      case 'print': printPuzzle(gs.puzzle, { answers: gs.completed }); return;
      case 'export': exportJson(); return;
      case 'share': SJ.Share.sharePuzzle(gs.puzzle, 'Мына сөзжұмбақты шешіп көр:'); return;
      case 'new': root.location.hash = '#home'; return;
      default: return;
    }
    const w2 = curWord();
    if (w2 >= 0) markClue(w2);
    gs.puzzle.words.forEach((_, i) => markClue(i));
    scheduleSave();
    afterChange();
  }

  /** Басып шығару: бос тор мен сұрақтар; opts.answers — келесі бетте жауаптары бар тор (мұғалімге). */
  function printPuzzle(p, opts) {
    const o = opts || {};
    const area = $('#printArea');
    area.textContent = '';
    const title = (p.custom && p.custom.title) || `Сөзжұмбақ · ${p.rows}×${p.cols} · ${DIFF_NAMES[p.difficulty] || ''}`;
    const starts = new Map();
    p.words.forEach((w) => starts.set(w.r * p.cols + w.c, w.num));
    const gridEl = (withLetters) => {
      const g = el('div', { class: 'print-grid' });
      g.style.gridTemplateColumns = `repeat(${p.cols}, 1fr)`;
      g.style.aspectRatio = `${p.cols} / ${p.rows}`;
      if (p.rows > p.cols) g.style.width = `${(15 * p.cols / p.rows).toFixed(2)}cm`;
      p.grid.forEach((row) => {
        for (const ch of row) {
          const k = g.children.length;
          const d = el('div', { class: ch === '#' ? 'v' : '' });
          if (starts.has(k)) d.appendChild(el('span', { text: starts.get(k) }));
          if (withLetters && ch !== '#') d.appendChild(el('b', { text: Alphabet.upper(ch) }));
          g.appendChild(d);
        }
      });
      return g;
    };
    area.appendChild(el('h1', { text: title }));
    area.appendChild(el('p', { class: 'print-name', text: 'Аты-жөні: ________________________   Сыныбы: ______   Күні: __________' }));
    area.appendChild(gridEl(false));
    const clues = el('div', { class: 'print-clues' });
    for (const dir of ['across', 'down']) {
      clues.appendChild(el('h3', { text: dir === 'across' ? 'Көлденеңінен' : 'Тігінен' }));
      p.words.filter((w) => w.dir === dir).forEach((w) => clues.appendChild(el('p', { text: `${w.num}. ${w.clue} (${w.len})` })));
    }
    area.appendChild(clues);
    if (o.answers) {
      const page = el('div', { class: 'print-page' }, [el('h1', { text: `${title} — жауаптары` }), gridEl(true)]);
      const list = el('div', { class: 'print-clues' });
      for (const dir of ['across', 'down']) {
        list.appendChild(el('h3', { text: dir === 'across' ? 'Көлденеңінен' : 'Тігінен' }));
        p.words.filter((w) => w.dir === dir).forEach((w) => list.appendChild(el('p', { text: `${w.num}. ${String(w.answer).toUpperCase()}` })));
      }
      page.appendChild(list);
      area.appendChild(page);
    }
    try { root.print(); } catch (e) { SJ.Fx.toast('Бұл ортада басып шығару қолжетімсіз'); }
  }

  /** Ойын нәтижесін бейімделу моделіне беру (әр сөз: көмексіз табылды ма). */
  function learnFrom() {
    const outcomes = gs.wordOutcomes();
    const progress = SJ.Learner.update(Store.progress(), outcomes);
    Store.saveProgress(progress);
    // ойын сөздігінде жоқ сөздердің анықтамасы қайталау сөзжұмбағы үшін сақталады
    const extra = Store.extraClues();
    let changed = false;
    for (const w of gs.puzzle.words) {
      if (!SJ.app.lexicon.has(w.answer) && w.clue) { extra[w.answer] = w.clue; changed = true; }
    }
    if (changed) Store.saveExtraClues(extra);
    return outcomes;
  }

  function exportJson() {
    const data = { app: 'sozjumbaq', version: 1, puzzle: gs.puzzle, state: gs.toJSON(), meta };
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `sozjumbaq-${gs.puzzle.rows}x${gs.puzzle.cols}-${gs.puzzle.seed}.json` });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------------- Аяқталу ----------------
  function finish() {
    stopClock();
    gs.completed = true;
    showTime();
    gs.allCells().forEach((k) => { paintCell(k); cellEls[k].classList.add('solved'); });
    const timeMs = Math.round(gs.elapsedMs);
    const hints = gs.hints.letters + gs.hints.words;
    const score = gs.score(timeMs);
    const p = gs.puzzle;
    const record = Store.recordFinish({
      date: SJ.Achievements.dateKey(new Date()), size: p.rows, cols: p.cols, difficulty: p.difficulty, theme: p.theme,
      timeMs, score, hints, words: p.words.length, daily: meta && meta.daily ? meta.daily : null,
      custom: meta && meta.custom ? String(meta.custom).slice(0, 60) : null,
    });
    Store.clearGame();
    const outcomes = learnFrom();
    if (meta && meta.review) Store.bump('reviews');
    showAnswers();
    SJ.Fx.confetti();
    const okWords = outcomes.filter((x) => x.ok).length;
    const streak = meta && meta.daily ? SJ.Achievements.streak(Store.stats().daily) : 0;
    const body = el('div', {}, [
      el('p', { class: 'result-big', text: fmtTime(timeMs) }),
      el('p', { text: `Ұпай: ${score} · Көмек: ${hints} · Сөздер: ${p.words.length}` }),
      el('p', { class: 'muted small', text: `Көмексіз табылған сөз: ${okWords} / ${outcomes.length}. Қиналған сөздер келесі сөзжұмбақтарда қайталанады.` }),
      streak > 1 ? el('p', { class: 'tag ok', text: `🔥 Күннің сөзжұмбағы: ${streak} күн қатарынан` }) : null,
      record ? el('p', { class: 'tag ok', text: 'Жаңа рекорд!' }) : null,
      el('p', { class: 'muted small', text: 'Жауаптар сұрақтар тізімінде көрсетілді: сөздерді қайталап шығуға болады.' }),
    ]);
    const shareText = [
      `Сөзжұмбақ${meta && meta.daily ? ` · күннің сөзжұмбағы ${meta.daily}` : meta && meta.custom ? ` · ${meta.custom}` : ''}`,
      `${p.rows}×${p.cols} · ${fmtTime(timeMs)} · көмек: ${hints} · ұпай: ${score}${streak > 1 ? ` · 🔥 ${streak} күн` : ''}`,
    ].join('\n');
    const actions = [
      { label: 'Нәтижемен бөлісу', keepOpen: true, onClick: async () => {
        const link = await SJ.Share.puzzleLink(p);
        await SJ.Share.share({ title: 'Сөзжұмбақ', text: `${shareText}\nОсы сөзжұмбақты сен де шешіп көр:`, url: link.url || undefined });
        Store.bump('shared');
        SJ.Achievements.announce(SJ.Achievements.evaluate());
      } },
      { label: 'Статистика', onClick: () => { root.location.hash = '#stats'; } },
      { label: 'Жаңа сөзжұмбақ', primary: true, onClick: () => { root.location.hash = '#home'; } },
    ];
    if (meta && meta.room && meta.session) submitRoom(meta, hints, body);
    if (meta && meta.gameId) {
      const name = el('input', { type: 'text', maxlength: '20', placeholder: 'Атыңыз', value: Store.settings().name || '' });
      body.appendChild(el('label', { class: 'field' }, [el('span', { text: 'Рейтингке есіміңізді жазыңыз' }), name]));
      actions.unshift({ label: 'Рейтингке жіберу', keepOpen: true, onClick: async () => {
        const nm = name.value.trim().slice(0, 20);
        if (!nm) { toast('Есіміңізді жазыңыз'); return; }
        Store.saveSettings({ name: nm });
        const res = await SJ.Fx.api('/api/scores', { body: { gameId: meta.gameId, name: nm, entries: gs.entries.join('|'), hints } });
        if (!res) toast('Сервер қолжетімсіз');
        else if (res.error) toast(res.error);
        else { SJ.Fx.closeModal(); toast(`Рейтингтегі орныңыз: ${res.rank}`, 3500); }
      } });
    }
    modal('Құттықтаймыз! Сөзжұмбақ шешілді', body, actions);
    SJ.Achievements.announce(SJ.Achievements.evaluate());
    if (onFinishCb) onFinishCb();
  }

  /** Сыныптағы ойын: шешімді серверге жіберу (уақытты сервер өлшейді). */
  async function submitRoom(m, hints, body) {
    const line = el('p', { class: 'tag', text: 'Нәтиже мұғалімге жіберіліп жатыр…' });
    body.appendChild(line);
    const res = await SJ.Fx.api(`/api/rooms/${m.room}/results`, { body: { session: m.session, entries: gs.entries.join('|'), hints } });
    if (!res) line.textContent = 'Сервер қолжетімсіз: нәтиже жіберілмеді';
    else if (res.error) line.textContent = res.error;
    else { line.textContent = `Нәтиже мұғалімге жіберілді · сыныптағы орныңыз: ${res.rank} (${res.solved} оқушы шешті)`; line.classList.add('ok'); }
  }

  // ---------------- Іске қосу ----------------
  function start(puzzle, options) {
    const o = options || {};
    if (gs) saveNow();
    stopClock();
    gs = new SJ.GameState.GameState(puzzle, o.state || null);
    meta = o.meta || {};
    warnedWrong = false;
    running = false;
    $('#screen-game').classList.remove('completed');
    render();
    const first = puzzle.words.findIndex((w, i) => !gs.wordDone(i));
    selectWord(first >= 0 ? first : 0);
    running = false; // таймер бірінші әрекеттен басталады
    showTime();
    focusTyper();
    $('#pauseCover').classList.add('hidden');
    if (!o.state) Store.recordStart();
    if (gs.completed) showAnswers();
    saveNow();
  }

  function pause(on) {
    if (!gs || gs.completed) return;
    if (on) { stopClock(); saveNow(); } else startClock();
    $('#pauseCover').classList.toggle('hidden', !on);
    $('#pauseBtn').setAttribute('aria-pressed', on ? 'true' : 'false');
    $('#pauseBtn').textContent = on ? 'Жалғастыру' : 'Кідірту';
  }

  function init() {
    SJ.Keyboard.mount($('#keyboard'), (k) => (k === 'back' ? backspace() : input(k)));
    if (Store.settings().kbd) document.documentElement.classList.add('kbd-on');
    $('#flagClue').addEventListener('click', () => {
      const wi = gs ? curWord() : -1;
      if (wi < 0) return;
      const w = gs.puzzle.words[wi];
      const on = Store.toggleFlag(w.answer, { clue: w.clue, theme: w.theme });
      showFlag(w.answer);
      toast(on ? 'Анықтама белгіленді. Тізімі «Сөздік» бетінде.' : 'Белгі алынды');
      focusTyper();
    });
    document.addEventListener('keydown', onKeyDown);
    $('#typer').addEventListener('input', onTyperInput);
    $('#prevClue').addEventListener('click', () => stepWord(-1));
    $('#nextClue').addEventListener('click', () => stepWord(1));
    $('#pauseBtn').addEventListener('click', () => pause(running));
    $('#resumePause').addEventListener('click', () => pause(false));
    document.querySelectorAll('[data-menu]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const list = document.getElementById(btn.dataset.menu);
        const open = !list.classList.contains('open');
        document.querySelectorAll('.menu-list.open').forEach((m) => m.classList.remove('open'));
        document.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
        list.classList.toggle('open', open);
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    });
    document.addEventListener('click', () => {
      document.querySelectorAll('.menu-list.open').forEach((m) => m.classList.remove('open'));
      document.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    });
    document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => action(b.dataset.act)));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && running) { stopClock(); saveNow(); }
    });
    root.addEventListener('pagehide', saveNow);
    tick = setInterval(() => { if (running) showTime(); }, 250);
  }

  /** Ойын экранынан шыққанда таймерді тоқтату. */
  function leave() { if (running) { stopClock(); saveNow(); } }

  SJ.Game = {
    init, start, leave, pause, focus: focusTyper, printPuzzle,
    current: () => gs,
    onFinish: (cb) => { onFinishCb = cb; },
  };
})(typeof self !== 'undefined' ? self : this);
