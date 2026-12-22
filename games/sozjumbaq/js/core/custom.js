/**
 * custom.js — мұғалімнің (кез келген пайдаланушының) өз сөздерінен сөзжұмбақ құру.
 *
 * Кіріс — мәтін, әр жолда бір сөз: «сөз — анықтама». Бөлгіш ретінде таб, «|», «—», «–»,
 * «:», «=» немесе бос орынмен қоршалған «-» қабылданады; жол басындағы «1.» сияқты нөмір
 * елемейді. Анықтамасы жоқ сөзге ойын сөздігіндегі анықтама алынады (бар болса).
 * Бірнеше сөзден тұратын жауап (мысалы, «ақпараттық жүйе») бос орынсыз жазылып,
 * анықтамаға «(2 сөз)» деген белгі қосылады.
 *
 * Генерацияның мақсаты кездейсоқ сөзжұмбақтан өзгеше: тығыздық емес, берілген сөздердің
 * барынша көбін ең ықшам торға орналастыру. Тор өлшемдері кішіден үлкенге қарай сыналады,
 * барлық сөз сыйған бірінші тор алынып, бос жиектері қиылады.
 *
 * Сөзжұмбақты бөлісу: сөздер, анықтамалар және олардың тордағы орны ықшам JSON-ға жазылып,
 * сығылады (deflate) да, сілтеменің «#play=…» бөлігіне қойылады. Сілтемені ашқан адам дәл
 * сол торды алады; тор тәуелсіз тексергіштен (validator.js) өтпесе, қабылданбайды.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./alphabet.js'), require('./lexicon.js'), require('./generator.js'),
      require('./grid.js'), require('./validator.js'));
  } else {
    const SJ = root.SJ;
    SJ.Custom = factory(SJ.Alphabet, SJ.Lexicon, SJ.Generator, SJ.Grid, SJ.Validator);
  }
})(typeof self !== 'undefined' ? self : this, function (Alphabet, LexMod, Generator, GridMod, Validator) {
  'use strict';

  const { Lexicon } = LexMod;
  const { Grid, ACROSS, DOWN } = GridMod;

  const LIMITS = { words: 100, minLen: 2, maxLen: 21, clue: 200, title: 80, maxSize: 21 };
  const LINE_RE = /^(.+?)\s*(?:\t|\||—|–|:|=|\s-\s)\s*(.*)$/;

  /** Анықтамада жауаптың түбірі бар ма (build_lexicon.py-дағы stem_of ережесімен бірдей). */
  function leaksAnswer(word, clue) {
    if (word.length < 3) return false;
    const stem = word.slice(0, Math.max(3, Math.min(word.length - 1, 5)));
    return Alphabet.normalize(clue).includes(stem);
  }

  /**
   * Мәтінді талдау. opts.bank — анықтамасы жоқ сөзге анықтама іздейтін ойын сөздігі (Lexicon).
   * Қайтарады: {items:[{w, c, line, auto}], missing:[{w, line}], errors:[{line, text, msg}], warnings:[...]}.
   */
  function parse(text, opts) {
    const o = opts || {};
    const items = [];
    const missing = [];
    const errors = [];
    const warnings = [];
    const seen = new Map();
    const lines = String(text || '').split(/\r?\n/);
    lines.forEach((raw, i) => {
      const line = i + 1;
      let t = raw.replace(/^\uFEFF/, '').trim();
      if (!t || t.startsWith('#') || t.startsWith('//')) return;
      t = t.replace(/^\d{1,3}[.)]\s+/, '').replace(/^[-•*]\s+/, '');
      const m = LINE_RE.exec(t);
      const rawWord = (m ? m[1] : t).trim();
      let clue = (m ? m[2] : '').trim();
      const parts = rawWord.split(/[\s\-‐‑‒–—]+/).filter(Boolean);
      const w = Alphabet.normalize(parts.join(''));
      if (!w) { errors.push({ line, text: raw, msg: 'Сөз жоқ' }); return; }
      const bad = [...w].find((ch) => Alphabet.code(ch) < 0);
      if (bad) {
        errors.push({ line, text: raw, msg: /[a-z]/i.test(bad) ? `«${bad}» — латын әрпі: сөзді кириллицамен жазыңыз` : `«${bad}» таңбасы әліпбиде жоқ` });
        return;
      }
      if (w.length < LIMITS.minLen) { errors.push({ line, text: raw, msg: 'Сөз кемінде 2 әріп болуы керек' }); return; }
      if (w.length > LIMITS.maxLen) { errors.push({ line, text: raw, msg: `Сөз ${LIMITS.maxLen} әріптен ұзын` }); return; }
      if (seen.has(w)) { errors.push({ line, text: raw, msg: `«${w}» сөзі ${seen.get(w)}-жолда бар` }); return; }
      seen.set(w, line);
      if (clue.length > LIMITS.clue) { errors.push({ line, text: raw, msg: `Анықтама ${LIMITS.clue} таңбадан ұзын` }); return; }
      let auto = false;
      if (!clue && o.bank) {
        const id = o.bank.idOf(w);
        if (id >= 0 && o.bank.entry(id).c) { clue = o.bank.entry(id).c; auto = true; }
      }
      if (!clue) { missing.push({ w, line, parts: parts.length }); return; }
      if (parts.length > 1 && !/\(\d+ сөз\)$/.test(clue)) clue += ` (${parts.length} сөз)`;
      if (leaksAnswer(w, clue)) warnings.push({ line, text: raw, msg: 'Анықтамада жауаптың түбірі бар' });
      items.push({ w, c: clue, line, auto });
    });
    if (items.length + missing.length > LIMITS.words) {
      errors.push({ line: 0, text: '', msg: `Сөз саны ${LIMITS.words}-ден аспауы керек` });
    }
    return { items: items.slice(0, LIMITS.words), missing, errors, warnings };
  }

  /** Қиылысу көрсеткіші: әріптердің орташа жиілігі (build_lexicon.py-дағы формуламен бірдей). */
  function crossability(word, letterFreq) {
    if (!letterFreq) return 0.5;
    let top = 0;
    for (const k of Object.keys(letterFreq)) top = Math.max(top, letterFreq[k]);
    let sum = 0;
    for (const ch of word) sum += letterFreq[ch] || 0;
    return top ? sum / (word.length * top) : 0.5;
  }

  function makeLexicon(items, letterFreq, title) {
    return new Lexicon({
      meta: { minLen: LIMITS.minLen, themes: { custom: title || 'Менің сөзжұмбағым' } },
      words: items.map((it) => ({ w: it.w, c: it.c, t: 'custom', l: 1, d: 0.3, x: crossability(it.w, letterFreq), f: 0, v: 1, s: 0 })),
    });
  }

  function hashSeed(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0) % 1000000007;
  }

  /**
   * Сөздер тізімінен сөзжұмбақ құру.
   * items — parse() нәтижесінің items өрісі; opts — {title, seed, timeLimitMs, letterFreq, maxNodes, size,
   * strategy (генератор стратегиясы — зерттеудегі салыстыру үшін)}.
   * Қайтарады: {puzzle, placed, total, unplaced:[сөз], sizeTried:[...]} немесе {error}.
   */
  function build(items, opts) {
    const o = opts || {};
    const list = (items || []).filter((it) => it && it.w && it.c);
    if (list.length < 2) return { error: 'Сөзжұмбақ үшін анықтамасы бар кемінде 2 сөз керек' };
    const title = String(o.title || '').trim().slice(0, LIMITS.title);
    const lex = makeLexicon(list, o.letterFreq, title);
    const n = lex.size;
    const longest = Math.max(...list.map((it) => it.w.length));
    const letters = list.reduce((s, it) => s + it.w.length, 0);
    // Бастапқы өлшем: ең ұзын сөз және әріптер саны (ықшам торда толтыру үлесі ≈ 0,7 болады деп)
    const start = o.size ? Math.max(longest, o.size)
      : Math.min(LIMITS.maxSize, Math.max(5, longest, Math.ceil(Math.sqrt(letters / 0.7))));
    const sizes = [];
    for (let s = start; s <= LIMITS.maxSize && sizes.length < (o.size ? 1 : 10); s++) sizes.push(s);
    const seed0 = o.seed === undefined ? hashSeed(list.map((it) => it.w).join(',')) : Number(o.seed) || 0;
    const budget = o.timeLimitMs || 4000;
    const clock = typeof performance !== 'undefined' && performance.now ? () => performance.now() : () => Date.now();
    const t0 = clock();
    let best = null;
    const tried = [];
    for (const s of sizes) {
      const left = budget - (clock() - t0);
      // түйін лимиті берілсе, нәтиже уақытқа тәуелсіз (детерминді) болуы үшін сағат ескерілмейді
      if (!o.maxNodes && tried.length && left < 150) break;
      tried.push(s);
      const p = Generator.generate(lex, {
        rows: s, cols: s, difficulty: 'medium', minWords: n, targetDensity: 1e-6, objective: 'words',
        minLen: LIMITS.minLen, maxLen: s, poolSize: n, seed: seed0 + s, maxNodes: o.maxNodes,
        timeLimitMs: o.maxNodes ? 600000 : Math.max(150, Math.min(left, s === sizes[sizes.length - 1] ? left : (n <= 12 ? 450 : 700))),
        strategy: Object.assign({ maxBranch: 4, maxBacktracks: 400 }, o.strategy || {}),
      });
      if (!p) continue;
      if (!best || p.words.length > best.words.length) best = p;
      if (p.words.length === n) break;
    }
    if (!best || best.words.length < 2) return { error: 'Сөздер бір-бірімен қиылыспады: ортақ әрпі бар сөздер қосыңыз' };
    const layout = best.words.map((w) => ({ w: w.answer, c: w.clue, r: w.r, col: w.c, dir: w.dir }));
    const puzzle = fromLayout(layout, { title, crop: true, seed: best.seed, stats: best.stats, letterFreq: o.letterFreq });
    if (!puzzle) return { error: 'Тор тексерістен өтпеді' };
    const placedSet = new Set(puzzle.words.map((w) => w.answer));
    return {
      puzzle,
      placed: puzzle.words.length,
      total: n,
      unplaced: list.filter((it) => !placedSet.has(it.w)).map((it) => it.w),
      sizeTried: tried,
    };
  }

  /**
   * Сөздердің тордағы орнынан сөзжұмбақ объектісін жасау және тексеру.
   * layout — [{w, c, r, col, dir: 'across'|'down'}]; opts.crop — бос жиектерді қию.
   */
  function fromLayout(layout, opts) {
    const o = opts || {};
    if (!Array.isArray(layout) || !layout.length || layout.length > LIMITS.words + 20) return null;
    const words = [];
    for (const it of layout) {
      if (!it || typeof it.w !== 'string' || typeof it.c !== 'string') return null;
      const w = Alphabet.normalize(it.w);
      if (!Alphabet.isWord(w) || w.length < LIMITS.minLen || w.length > 25 || !it.c.trim() || it.c.length > 300) return null;
      const r = Number(it.r);
      const c = Number(it.col);
      if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r > 40 || c > 40) return null;
      if (it.dir !== 'across' && it.dir !== 'down') return null;
      words.push({ w, c: it.c.trim().slice(0, 300), r, col: c, dir: it.dir === 'across' ? ACROSS : DOWN });
    }
    let r0 = 0;
    let c0 = 0;
    let rows = 0;
    let cols = 0;
    let maxR = -1;
    let maxC = -1;
    let minR = Infinity;
    let minC = Infinity;
    for (const x of words) {
      const endR = x.r + (x.dir === DOWN ? x.w.length - 1 : 0);
      const endC = x.col + (x.dir === ACROSS ? x.w.length - 1 : 0);
      minR = Math.min(minR, x.r); minC = Math.min(minC, x.col);
      maxR = Math.max(maxR, endR); maxC = Math.max(maxC, endC);
    }
    if (o.crop || o.rows === undefined) { r0 = minR; c0 = minC; rows = maxR - minR + 1; cols = maxC - minC + 1; } else {
      rows = o.rows; cols = o.cols;
    }
    if (rows < 2 || cols < 2 || rows > 25 || cols > 25 || maxR - r0 >= rows || maxC - c0 >= cols) return null;
    const lex = makeLexicon(words.map((x) => ({ w: x.w, c: x.c })), o.letterFreq, o.title);
    if (lex.size !== words.length) return null; // қайталанған сөз
    const grid = new Grid(rows, cols);
    for (const x of words) {
      const id = lex.idOf(x.w);
      grid.place(id, lex.codes(id), x.r - r0, x.col - c0, x.dir);
    }
    const puzzle = Generator.buildPuzzle(lex, grid, {
      rows, cols, seed: o.seed || 0, difficulty: 'medium', theme: null,
      goal: { minWords: words.length, targetDensity: 0, met: true },
      stats: Object.assign({}, o.stats || {}),
      strategy: { anchor: 'mrv', value: 'score', index: 'bitset', objective: 'words' },
    });
    puzzle.words.forEach((w) => { w.theme = 'custom'; });
    puzzle.custom = { title: o.title || '' };
    const check = Validator.validate(puzzle);
    return check.ok ? puzzle : null;
  }

  // ---------------- Бөлісу (сілтеме) ----------------

  /** Сөзжұмбақтың ықшам түрі: {v, t, w:[[сөз, анықтама, жол, баған, бағыт]]}. */
  function compact(puzzle) {
    return {
      v: 1,
      t: (puzzle.custom && puzzle.custom.title) || '',
      d: puzzle.difficulty || 'medium',
      w: puzzle.words.map((w) => [w.answer, w.clue, w.r, w.c, w.dir === 'across' ? 0 : 1]),
    };
  }

  /** Ықшам түрден сөзжұмбақ (тексерілген) не null. */
  function fromCompact(obj) {
    if (!obj || typeof obj !== 'object' || obj.v !== 1 || !Array.isArray(obj.w)) return null;
    const layout = obj.w.map((x) => (Array.isArray(x) && x.length === 5
      ? { w: x[0], c: x[1], r: x[2], col: x[3], dir: x[4] === 1 ? 'down' : x[4] === 0 ? 'across' : '' } : null));
    if (layout.some((x) => !x)) return null;
    const title = typeof obj.t === 'string' ? obj.t.slice(0, LIMITS.title) : '';
    const puzzle = fromLayout(layout, { title, crop: true });
    if (puzzle && ['easy', 'medium', 'hard'].includes(obj.d)) puzzle.difficulty = obj.d;
    return puzzle;
  }

  function toB64url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromB64url(s) {
    const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function pipe(bytes, stream) {
    const buf = await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
    return new Uint8Array(buf);
  }

  /** Ықшам объектіні сілтемеге жарамды мәтінге айналдыру («z» — сығылған, «j» — сығылмаған). */
  async function encodeShare(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream === 'function') {
      try { return 'z' + toB64url(await pipe(bytes, new CompressionStream('deflate-raw'))); } catch (e) { /* сығусыз */ }
    }
    return 'j' + toB64url(bytes);
  }

  /** encodeShare() нәтижесін кері ашу. Қате не тым үлкен дерек болса — null. */
  async function decodeShare(text) {
    try {
      const s = String(text || '').trim();
      if (s.length < 2 || s.length > 60000 || !/^[zj][A-Za-z0-9_-]+$/.test(s)) return null;
      let bytes = fromB64url(s.slice(1));
      if (s[0] === 'z') {
        if (typeof DecompressionStream !== 'function') return null;
        bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
      }
      if (bytes.length > 200000) return null;
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
      return null;
    }
  }

  return { parse, build, fromLayout, compact, fromCompact, encodeShare, decodeShare, leaksAnswer, crossability, LIMITS };
});
