/**
 * app.js — қолданбаны іске қосу: сөздікті жүктеу, экрандар арасында ауысу, ойын бастау.
 *
 * Қолданба екі режимде жұмыс істейді:
 *   • index.html файлын тікелей ашқанда — толық офлайн, сөзжұмбақ браузерде құрастырылады;
 *   • сервер арқылы ашқанда (npm start) — сөзжұмбақты сервер құрастырады, нәтиже серверде
 *     тексеріліп, рейтингке жазылады; офлайн кэш (service worker) іске қосылады.
 */
(function (root) {
  'use strict';
  const SJ = root.SJ;
  const { $, busy, toast } = SJ.Fx;
  const Store = SJ.Store;

  const lexicon = new SJ.Lexicon.Lexicon(root.SOZDIK || { words: [] });
  const SCREENS = ['home', 'create', 'game', 'stats', 'lab', 'dict', 'help'];
  const inited = new Set();
  let server = false;
  // Бет алғаш ашылғанда фокус жылжытылмайды: ендірілген беттер оны пайдаланушы әрекетінсіз рұқсат етпейді
  let booted = false;

  /** Күннің сөзжұмбағы (параметрлері — js/core/daily.js, сервермен ортақ). */
  function dailyParams(dateStr) { return SJ.Daily.params(dateStr, lexicon); }
  const DETERMINISTIC = SJ.Daily.DETERMINISTIC;

  function generateLocal(params, extra) {
    return SJ.Generator.generate(lexicon, Object.assign({
      rows: params.size, cols: params.size, difficulty: params.difficulty, theme: params.theme || null,
      themeOnly: !!params.themeOnly, seed: params.seed,
      timeLimitMs: params.size >= 21 ? 15000 : 5000,
    }, extra || {}));
  }

  function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

  /**
   * Ойыншыға бейімделу: қайталау мерзімі келген сөздер «соңғы ойындар» айыппұлынан босатылады
   * және жеке салмақ алады (learner.js), сондықтан келесі сөзжұмбақта қайта шығады.
   */
  function adaptiveOptions() {
    const progress = Store.progress();
    const due = SJ.Learner.dueWords(progress, undefined, lexicon);
    const recent = Store.recentWords();
    for (const w of due) recent.delete(w);
    return { recent, personal: SJ.Learner.personalWeights(lexicon, progress), due };
  }

  async function newGame(params) {
    busy(true);
    await wait(30);
    let puzzle = null;
    let gameId = null;
    const adapt = adaptiveOptions();
    if (server) {
      const res = await SJ.Fx.api('/api/games', { body: { size: params.size, difficulty: params.difficulty, theme: params.theme || '', themeOnly: !!params.themeOnly, review: adapt.due.slice(0, 60) }, timeoutMs: 20000 });
      if (res && res.puzzle) { puzzle = res.puzzle; gameId = res.gameId; }
    }
    if (!puzzle) {
      puzzle = generateLocal(Object.assign({}, params, { seed: Math.floor(Math.random() * 1e9) }), { recent: adapt.recent, personal: adapt.personal });
    }
    busy(false);
    if (!puzzle) { toast('Сөзжұмбақ құрылмады — басқа параметр таңдап көріңіз'); return; }
    Store.pushRecent(puzzle.words.map((w) => w.answer));
    playPuzzle(puzzle, { gameId });
  }

  async function dailyGame() {
    const d = dailyParams();
    const saved = Store.loadGame();
    if (saved && saved.meta && saved.meta.daily === d.date && saved.state && !saved.state.completed) { resumeGame(); return; }
    busy(true);
    await wait(30);
    let puzzle = null;
    let gameId = null;
    if (server) {
      const res = await SJ.Fx.api('/api/games', { body: { daily: d.date }, timeoutMs: 20000 });
      if (res && res.puzzle) { puzzle = res.puzzle; gameId = res.gameId; }
    }
    if (!puzzle) puzzle = SJ.Generator.generate(lexicon, SJ.Daily.generatorOptions(d));
    busy(false);
    if (!puzzle) { toast('Күннің сөзжұмбағы құрылмады'); return; }
    playPuzzle(puzzle, { daily: d.date, gameId });
  }

  /**
   * Қайталау сөзжұмбағы: қайталау мерзімі келген сөздерден (жетпесе — үйреніп жүрген және жаңа
   * сөздерден) ықшам тор құрастырылады (custom.js).
   */
  async function reviewGame() {
    const progress = Store.progress();
    const extra = Store.extraClues();
    const due = SJ.Learner.dueWords(progress);
    const clueOf = (w) => {
      const id = lexicon.idOf(w);
      if (id >= 0) return lexicon.entry(id).c;
      return extra[w] || '';
    };
    const items = [];
    const seen = new Set();
    const add = (w) => { if (items.length >= 24 || seen.has(w)) return; const c = clueOf(w); if (!c) return; seen.add(w); items.push({ w, c }); };
    due.forEach(add);
    const fromDue = items.length;
    if (items.length < 8) {
      // үйреніп жүрген сөздер: соңғы кездескендері алдымен
      Object.keys(progress).filter((w) => SJ.Learner.status(progress[w]) === 'learning')
        .sort((a, b) => (progress[b].last || 0) - (progress[a].last || 0)).forEach(add);
    }
    if (items.length < 8) {
      const s = Store.settings();
      const p = generateLocal({ size: 10, difficulty: s.difficulty, seed: Math.floor(Math.random() * 1e9) }, { recent: Store.recentWords() });
      if (p) p.words.forEach((w) => add(w.answer));
    }
    if (items.length < 2) { toast('Қайталайтын сөз әлі жоқ: алдымен бірнеше сөзжұмбақ шешіңіз'); return; }
    busy(true, 'Қайталау сөзжұмбағы құрастырылып жатыр…');
    await wait(30);
    const res = SJ.Custom.build(items, { title: 'Қайталау', letterFreq: lexicon.meta.letterFreq, seed: Math.floor(Math.random() * 1e9), timeLimitMs: 3000 });
    busy(false);
    if (res.error) { toast(res.error); return; }
    playPuzzle(res.puzzle, { review: true, custom: 'Қайталау сөзжұмбағы', reviewDue: fromDue });
  }

  /**
   * Файлдағы не кодтағы деректен сөзжұмбақ: ықшам түр ({v, w}), «Құрастыру» файлы ({kind:'custom'})
   * не ойын экранынан экспортталған толық сөзжұмбақ ({app, puzzle}). Тексерістен өтпесе — null.
   */
  function puzzleFromData(data) {
    if (!data || typeof data !== 'object') return null;
    if (data.v === 1 && Array.isArray(data.w)) return SJ.Custom.fromCompact(data);
    if (data.app === 'sozjumbaq' && data.puzzle) {
      if (data.puzzle.v === 1 && Array.isArray(data.puzzle.w)) return SJ.Custom.fromCompact(data.puzzle);
      const p = data.puzzle;
      if (!p || !Array.isArray(p.words) || !Array.isArray(p.grid)) return null;
      // толық пішімді де ықшам түр арқылы қайта құрып тексереміз
      const back = SJ.Custom.fromCompact({ v: 1, t: (p.custom && p.custom.title) || '', d: p.difficulty, w: p.words.map((w) => [String(w.answer), String(w.clue), w.r, w.c, w.dir === 'across' ? 0 : 1]) });
      return back;
    }
    return null;
  }

  /** Код не сілтеме бойынша ашу: сынып коды (6 таңба), сөзжұмбақ коды не сілтеме. */
  async function openCode(raw) {
    const text = String(raw || '').trim();
    if (!text) { toast('Кодты жазыңыз'); return; }
    const hashPart = text.includes('#') ? text.slice(text.indexOf('#') + 1) : text;
    const mPlay = /^play=([zj][A-Za-z0-9_-]+)$/.exec(hashPart);
    const mRoom = /^room=([A-Za-z0-9]{6})$/.exec(hashPart);
    if (mRoom || /^[A-Za-z0-9]{6}$/.test(hashPart)) { joinRoom((mRoom ? mRoom[1] : hashPart).toUpperCase()); return; }
    const code = mPlay ? mPlay[1] : hashPart;
    const data = await SJ.Custom.decodeShare(code);
    const puzzle = data && puzzleFromData(data);
    if (!puzzle) { toast('Код қате не толық көшірілмеген'); return; }
    playPuzzle(puzzle, { custom: (puzzle.custom && puzzle.custom.title) || 'Досыңыз жіберген сөзжұмбақ', shared: true });
  }

  /** Мұғалім таратқан сөзжұмбаққа кодпен қосылу. */
  async function joinRoom(code) {
    if (!server) { toast('Сыныппен ойнау үшін бағдарлама мұғалімнің серверінде ашылуы керек'); return; }
    const res = await SJ.Fx.api(`/api/rooms/${code}`);
    if (!res || res.error) { toast(res && res.error ? res.error : 'Сервер қолжетімсіз'); return; }
    const puzzle = SJ.Custom.fromCompact(res.puzzle);
    if (!puzzle) { toast('Сөзжұмбақ тексерістен өтпеді'); return; }
    const { el } = SJ.Fx;
    const name = el('input', { type: 'text', maxlength: '20', placeholder: 'Аты-жөніңіз', value: Store.settings().name || '' });
    const body = el('div', {}, [
      el('p', { text: `${res.title} · ${puzzle.words.length} сөз` }),
      el('label', { class: 'field' }, [el('span', { text: 'Мұғалім нәтижеңізді осы атпен көреді' }), name]),
    ]);
    SJ.Fx.modal(`Сынып: ${code}`, body, [
      { label: 'Бас тарту' },
      { label: 'Бастау', primary: true, keepOpen: true, onClick: async () => {
        const nm = name.value.trim().slice(0, 20);
        if (!nm) { toast('Атыңызды жазыңыз'); name.focus(); return; }
        Store.saveSettings({ name: nm });
        const j = await SJ.Fx.api(`/api/rooms/${code}/join`, { body: { name: nm } });
        if (!j || j.error) { toast(j && j.error ? j.error : 'Сервер қолжетімсіз'); return; }
        SJ.Fx.closeModal();
        playPuzzle(puzzle, { room: code, session: j.session, player: nm, custom: res.title });
      } },
    ]);
    setTimeout(() => name.focus(), 30);
  }

  function resumeGame() {
    const saved = Store.loadGame();
    if (!saved) { toast('Сақталған ойын жоқ'); go('home'); return; }
    SJ.Game.start(saved.puzzle, { state: saved.state, meta: saved.meta || {} });
    go('game', true);
  }

  function playPuzzle(puzzle, meta) {
    SJ.Game.start(puzzle, { meta: meta || {} });
    go('game', true);
  }

  // ---------------- Экрандар ----------------
  function go(name, silent) {
    if (silent) {
      if (root.location.hash !== `#${name}`) {
        // кейбір ендірілген беттерде (sandbox) history қолжетімсіз болуы мүмкін
        try { root.history.replaceState(null, '', `#${name}`); } catch (e) { /* мекенжай өзгермей қалады */ }
      }
      show(name);
    } else {
      root.location.hash = `#${name}`;
    }
  }

  function show(name) {
    const screen = SCREENS.includes(name) ? name : 'home';
    if (!$('#modal').classList.contains('hidden')) SJ.Fx.closeModal();
    if (screen !== 'game') SJ.Game.leave();
    SCREENS.forEach((s) => $(`#screen-${s}`).classList.toggle('active', s === screen));
    document.querySelectorAll('[data-nav]').forEach((a) => {
      if (a.dataset.nav === screen) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (screen === 'home') SJ.Screens.refreshHome();
    if (screen === 'stats') SJ.Screens.renderStats();
    if (screen === 'dict') {
      if (!inited.has('dict')) { SJ.Screens.initDict(); inited.add('dict'); }
      SJ.Screens.renderDict();
    }
    if (screen === 'lab') SJ.Lab.enter();
    if (screen === 'create') {
      if (!inited.has('create')) { SJ.Create.init(); inited.add('create'); }
      SJ.Create.enter();
    }
    if (screen === 'game' && !SJ.Game.current()) {
      const saved = Store.loadGame();
      if (saved) { SJ.Game.start(saved.puzzle, { state: saved.state, meta: saved.meta || {} }); } else { go('home'); return; }
    }
    if (screen === 'game') { root.scrollTo(0, 0); if (booted) SJ.Game.focus(); return; }
    const h = document.querySelector(`#screen-${screen} h1`);
    if (booted && h && screen !== 'game') { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
    root.scrollTo(0, 0);
  }

  function route() {
    const name = (root.location.hash || '').replace(/^#\/?/, '') || 'home';
    // Бөлісілген сөзжұмбақ (#play=…) не сынып коды (#room=…)
    if (/^(play|room)=/.test(name)) {
      try { root.history.replaceState(null, '', '#home'); } catch (e) { /* мекенжай өзгермей қалады */ }
      show('home');
      const run = () => openCode(name);
      if (name.startsWith('room=') && !serverChecked) pendingRoom = run; else run();
      return;
    }
    // «#main» сияқты бет ішіндегі сілтеме экранды ауыстырмайды
    if (!SCREENS.includes(name) && document.getElementById(name)) return;
    show(name);
  }

  // ---------------- Тақырып (түнгі/күндізгі) ----------------
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
  }
  function initTheme() {
    const s = Store.settings();
    const prefersDark = root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(s.theme || (prefersDark ? 'dark' : 'light'));
    $('#themeToggle').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      Store.saveSettings({ theme: next });
    });
  }

  let serverChecked = false;
  let pendingRoom = null;

  async function detectServer() {
    const res = await SJ.Fx.api('/api/health', { timeoutMs: 2500 });
    server = !!(res && res.ok);
    SJ.app.server = server;
    SJ.app.llm = !!(res && res.llm);
    serverChecked = true;
    if (server && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
    SJ.Screens.refreshHome();
    if (inited.has('create')) SJ.Create.enter();
    if (pendingRoom) { const run = pendingRoom; pendingRoom = null; run(); }
  }

  SJ.app = { lexicon, newGame, dailyGame, resumeGame, reviewGame, playPuzzle, puzzleFromData, openCode, joinRoom,
    dailyParams, generateLocal, adaptiveOptions, server: false, llm: false, DETERMINISTIC };

  function boot() {
    initTheme();
    if (!lexicon.size) {
      $('#lexMeta').textContent = 'Сөздік жүктелмеді: data/sozdik.js файлын тексеріңіз.';
    }
    SJ.Game.init();
    SJ.Screens.initHome();
    SJ.Screens.initStats();
    SJ.Lab.init();
    $('#aboutVersion').textContent = `Сөздік нұсқасы: ${lexicon.size} сөз. Сөзжұмбақ генераторы: CSP + MRV + артқа қайту.`;
    root.addEventListener('hashchange', route);
    route();
    booted = true;
    detectServer();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof self !== 'undefined' ? self : this);
