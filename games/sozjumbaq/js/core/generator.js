/**
 * generator.js — сөзжұмбақ генерациясы: шектеулерді қанағаттандыру (CSP) және артқа қайту.
 *
 * Есептің қойылымы. Тор — rows×cols. Айнымалылар — зәкірлер: толтырылған, бірақ
 * перпендикуляр бағытта бос ұяшықтар. Әр зәкірдің домені — сол ұяшық арқылы өтетін,
 * ережеге сай слоттарға (grid.spans) сыятын, әлі қолданылмаған сөздер. Шектеулер:
 * қиылыстағы әріптердің сәйкестігі, көршілес ұяшықтар ережесі (grid.js), сөздің
 * қайталанбауы, тордың байланыстылығы.
 *
 * Іздеу (бір әрекет):
 *   1. Бастапқы сөз торың ортасына қойылады (ұзын, қиылысу көрсеткіші жоғары сөз).
 *   2. Әр қадамда барлық зәкірдің домен өлшемі маска индексімен (pattern-index.js) есептеледі.
 *   3. Ең көп шектелген зәкір (MRV — minimum remaining values) таңдалады: мүмкіндігі аз
 *      орын бірінші толтырылады, кейін оны басқа сөздер «жауып» тастамайды.
 *   4. Мәндер (сөз + слот) эвристикалық ұпай бойынша реттеледі: қиылыстар саны,
 *      сөз іріктеу ұпайы (selector.js), ұзындық, тор ортасына жақындық.
 *   5. Тығырыққа тірелгенде (бірде-бір сөз сыймайды), ал мақсат (сөз саны мен тығыздық)
 *      орындалмаса — артқа қайту: соңғы сөз алынып, келесі кандидат қойылады.
 *   6. Артқа қайту лимиті біткенде жаңа бастапқы сөзбен қайта бастау (restart);
 *      ең жақсы нәтиже сақталады. Уақыт шегі біткенде ең жақсы нәтиже қайтарылады,
 *      ал мақсат орындалмаса, талаптар бейімделіп төмендетіледі.
 *
 * Мақсат функциясы: тығыздық (толтырылған ұяшық үлесі) + қиылыстар үлесі + сөз саны.
 * Мұғалімнің өз тізімі үшін (custom.js) басқа мақсат қолданылады: берілген сөздердің
 * барынша көбін орналастыру (objective: 'words').
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./grid.js'), require('./pattern-index.js'), require('./selector.js'),
      require('./rng.js'), require('./alphabet.js'));
  } else {
    const SJ = root.SJ;
    SJ.Generator = factory(SJ.Grid, SJ.PatternIndex, SJ.Selector, SJ.Rng, SJ.Alphabet);
  }
})(typeof self !== 'undefined' ? self : this, function (GridMod, PatternIndex, Selector, Rng, Alphabet) {
  'use strict';

  const { Grid, ACROSS, DOWN } = GridMod;
  const now = typeof performance !== 'undefined' && performance.now
    ? () => performance.now() : () => Date.now();

  /** Тор өлшеміне қарай әдепкі мақсаттар (тәжірибе нәтижесінде калибрленген). */
  function defaultTargets(rows, cols) {
    const area = rows * cols;
    return {
      minWords: Math.max(6, Math.round(area / 10)),
      // ТЗ талабы: тығыздық ≥ 60 %. Эксперимент көрсеткендей, 10×10…21×21 торларында
      // бұл мақсатқа 1 секундқа жетпей жетеміз (docs/testileu-esebi.md).
      targetDensity: 0.6,
    };
  }

  const DEFAULT_STRATEGY = {
    anchor: 'mrv',         // 'mrv' | 'max' | 'random' | 'order'
    value: 'score',        // 'score' | 'random'
    index: 'bitset',       // 'bitset' | 'trie' | 'scan'
    maxBranch: 3,          // бір зәкірде қарастырылатын кандидаттар саны
    maxBacktracks: 250,    // бір әрекеттегі артқа қайту лимиті
    restarts: true,
    weights: { cross: 2.0, word: 1.2, len: 0.8, center: 0.5, noise: 0.25, theme: 2.5 },
  };

  function objective(grid) {
    if (!grid.placed.length) return -1;
    const cross = grid.filled ? grid.crossings / grid.filled : 0;
    return grid.density() + 0.15 * cross + 0.002 * grid.placed.length;
  }

  /** Өз тізімінен құрастырғанда: алдымен сөз саны, сосын ықшамдық пен қиылыстар. */
  function objectiveWords(grid) {
    if (!grid.placed.length) return -1;
    const cross = grid.filled ? grid.crossings / grid.filled : 0;
    return grid.placed.length + 0.5 * grid.density() + 0.1 * cross;
  }

  /**
   * Сөзжұмбақ құру.
   * lexicon — Lexicon; opts — {rows, cols, difficulty, theme, seed, timeLimitMs,
   * minWords, targetDensity, recent, strategy, minLen, maxLen, poolSize, maxNodes,
   * objective ('density' | 'words'), personal (жеке қайталау салмағы, selector.js),
   * focus (басымдық берілетін сөз id-лері: қайталау сөзжұмбағы)}.
   * maxNodes — түйіндер лимиті: уақытқа тәуелсіз, сондықтан бірдей seed әрқашан бірдей
   * сөзжұмбақ береді (күнделікті сөзжұмбақ пен серверде қайта тексеру үшін).
   */
  function generate(lexicon, opts) {
    const o = Object.assign({ rows: 15, cols: 15, difficulty: 'medium', theme: null }, opts || {});
    const seed = o.seed === undefined ? Date.now() : o.seed;
    const strategy = Object.assign({}, DEFAULT_STRATEGY, o.strategy || {});
    strategy.weights = Object.assign({}, DEFAULT_STRATEGY.weights, (o.strategy && o.strategy.weights) || {});
    const targets = defaultTargets(o.rows, o.cols);
    const minWords = o.minWords || targets.minWords;
    const targetDensity = o.targetDensity || targets.targetDensity;
    const timeLimit = o.timeLimitMs || 3000;
    const maxNodes = o.maxNodes || Infinity;
    const minLen = o.minLen || 3;
    const maxLen = Math.min(o.maxLen || Math.max(o.rows, o.cols), Math.max(o.rows, o.cols));
    const t0 = now();
    const deadline = t0 + timeLimit;
    const rng = Rng.create(seed);

    // 1) Сөз іріктеу
    const sel = Selector.select(lexicon, {
      difficulty: o.difficulty, theme: o.theme, maxLen, minLen, seed,
      recent: o.recent, poolSize: o.poolSize, themeOnly: o.themeOnly, personal: o.personal,
    });
    const score = o.objective === 'words' ? objectiveWords : objective;
    const tIndex0 = now();
    const index = PatternIndex.create(strategy.index, lexicon.words, sel.ids);
    const indexMs = now() - tIndex0;
    const used = new Uint8Array(lexicon.size);
    const W = strategy.weights;
    // Тақырып таңдалса — тақырып сөздеріне мән ретінде басымдық (ТЗ: тақырыптық сәйкестік)
    const themed = new Uint8Array(lexicon.size);
    if (o.theme) for (const id of sel.ids) if (lexicon.inTheme(id, o.theme)) themed[id] = 1;
    // Қайталау сөзжұмбағы: қайталау мерзімі келген сөздерге тақырып сөздері сияқты басымдық
    if (o.focus) for (const id of o.focus) if (id >= 0 && id < lexicon.size) themed[id] = 1;

    const stats = { attempts: 0, nodes: 0, backtracks: 0, queries: 0, indexMs, poolSize: sel.ids.length };

    // Бастапқы сөз үшін кандидаттар: ұзындығы тордың жартысынан көп сөздер.
    const seedMin = Math.max(minLen, Math.ceil(Math.max(o.rows, o.cols) * 0.45));
    const seedMax = Math.max(seedMin, Math.min(maxLen, Math.max(o.rows, o.cols) - 2));
    let seedIds = sel.ids.filter((id) => {
      const L = lexicon.codes(id).length;
      return L >= seedMin && L <= seedMax;
    });
    if (!seedIds.length) seedIds = sel.ids.slice();

    let best = null;
    let bestObj = -Infinity;
    let bestMeetsGoal = false;

    function valueScore(span, id) {
      if (strategy.value === 'random') return rng.next();
      const cr = (o.rows - 1) / 2;
      const cc = (o.cols - 1) / 2;
      const midR = span.dir === DOWN ? span.r + (span.len - 1) / 2 : span.r;
      const midC = span.dir === ACROSS ? span.c + (span.len - 1) / 2 : span.c;
      const dist = (Math.abs(midR - cr) + Math.abs(midC - cc)) / (cr + cc + 1);
      return W.cross * span.crossings + W.word * sel.norm[id] + W.len * (span.len / maxLen) +
        W.center * (1 - dist) + W.theme * themed[id] + W.noise * rng.gumbel();
    }

    /** MRV бойынша зәкір таңдап, оның кандидаттарын қайтару (тығырық болса — null). */
    function nextChoice(grid) {
      const anchors = grid.anchors();
      if (!anchors.length) return null;
      const scored = [];
      for (const a of anchors) {
        const spans = [];
        let count = 0;
        grid.spans(a, a.dir, minLen, maxLen, (span) => {
          stats.queries++;
          const n = index.count(span.pattern);
          if (n > 0) { count += n; spans.push(span); }
        });
        if (count > 0) scored.push({ a, spans, count, tie: rng.next() });
      }
      if (!scored.length) return null;
      if (strategy.anchor === 'mrv') scored.sort((x, y) => x.count - y.count || x.tie - y.tie);
      else if (strategy.anchor === 'max') scored.sort((x, y) => y.count - x.count || x.tie - y.tie);
      else if (strategy.anchor === 'random') scored.sort((x, y) => x.tie - y.tie);
      // 'order' — торды жол бойымен қарау реті сақталады
      for (const s of scored) {
        const cands = [];
        for (const span of s.spans) {
          for (const id of index.query(span.pattern)) {
            if (used[id]) continue;
            cands.push({ id, span, v: valueScore(span, id) });
          }
        }
        if (cands.length) {
          cands.sort((x, y) => y.v - x.v);
          return cands.slice(0, strategy.maxBranch);
        }
      }
      return null;
    }

    function put(grid, cand) {
      const { span, id } = cand;
      grid.place(id, lexicon.codes(id), span.r, span.c, span.dir);
      used[id] = 1;
      stats.nodes++;
    }

    function take(grid) {
      const w = grid.pop();
      if (w) used[w.id] = 0;
    }

    function consider(grid) {
      const obj = score(grid);
      const meets = grid.placed.length >= minWords && grid.density() >= targetDensity;
      if ((meets && !bestMeetsGoal) || (meets === bestMeetsGoal && obj > bestObj)) {
        best = { snap: grid.snapshot(), filled: grid.filled, crossings: grid.crossings, density: grid.density() };
        bestObj = obj;
        bestMeetsGoal = meets;
      }
      return meets;
    }

    // 2) Іздеу циклы: әрекет → артқа қайту → қайта бастау
    while (now() < deadline && stats.nodes < maxNodes) {
      // Бірде-бір сөз қиылыспайтын тізімде (мысалы, ортақ әрпі жоқ екі сөз) әрекеттер бос қайталанбасын
      if (stats.attempts > 50 * (stats.nodes + 1)) break;
      stats.attempts++;
      const grid = new Grid(o.rows, o.cols);
      used.fill(0);
      // бастапқы сөз: жоғары ұпайлы ұзын сөздердің бірі
      const pickFrom = seedIds.slice(0, Math.max(8, Math.ceil(seedIds.length * 0.15)));
      const sid = pickFrom[rng.int(pickFrom.length)];
      const codes = lexicon.codes(sid);
      const dir = rng.next() < 0.5 ? ACROSS : DOWN;
      if (dir === ACROSS) {
        grid.place(sid, codes, Math.floor(o.rows / 2), Math.floor((o.cols - codes.length) / 2), ACROSS);
      } else {
        grid.place(sid, codes, Math.floor((o.rows - codes.length) / 2), Math.floor(o.cols / 2), DOWN);
      }
      used[sid] = 1;

      const stack = [];
      let backtracks = 0;
      let done = false;
      while (!done) {
        if (stats.nodes >= maxNodes) break;
        if ((stats.nodes & 15) === 0 && now() > deadline) break;
        const cands = nextChoice(grid);
        if (cands) {
          stack.push({ cands, i: 0 });
          put(grid, cands[0]);
          continue;
        }
        // тығырық (жапырақ): нәтижені бағалау
        if (consider(grid)) { done = true; break; }
        if (!strategy.maxBacktracks || backtracks >= strategy.maxBacktracks) break;
        // артқа қайту: кандидаты қалған ең жақын деңгейге дейін
        let resumed = false;
        while (stack.length) {
          const top = stack[stack.length - 1];
          take(grid);
          top.i++;
          if (top.i < top.cands.length) {
            backtracks++;
            stats.backtracks++;
            put(grid, top.cands[top.i]);
            resumed = true;
            break;
          }
          stack.pop();
        }
        if (!resumed) break;
      }
      if (done && bestMeetsGoal) break;
      if (!strategy.restarts) break;
    }

    if (!best) return null;

    // 3) Нәтижені тор ортасына келтіру және нөмірлеу
    const raw = Grid.fromSnapshot(o.rows, o.cols, best.snap, 0, 0);
    const bb = raw.bbox();
    const dr = Math.floor((o.rows - bb.h) / 2) - bb.r0;
    const dc = Math.floor((o.cols - bb.w) / 2) - bb.c0;
    const grid = Grid.fromSnapshot(o.rows, o.cols, best.snap, dr, dc);
    const timeMs = now() - t0;
    return buildPuzzle(lexicon, grid, {
      rows: o.rows, cols: o.cols, seed, difficulty: o.difficulty || 'medium', theme: o.theme || null,
      goal: { minWords, targetDensity, met: bestMeetsGoal },
      stats: Object.assign(stats, { timeMs: Math.round(timeMs * 10) / 10 }),
      strategy: { anchor: strategy.anchor, value: strategy.value, index: strategy.index,
        maxBranch: strategy.maxBranch, maxBacktracks: strategy.maxBacktracks, restarts: strategy.restarts },
    });
  }

  /** Тордан ойынға дайын сөзжұмбақ объектісін жасау. */
  function buildPuzzle(lexicon, grid, info) {
    const nums = grid.numbering();
    const words = grid.placed.map((p, i) => {
      const e = lexicon.entry(p.id);
      return {
        num: nums[i],
        order: i, // орналастыру реті (алгоритм зертханасындағы анимация үшін)
        dir: p.dir === ACROSS ? 'across' : 'down',
        r: p.r, c: p.c, len: p.codes.length,
        answer: e.w,
        clue: lexicon.clueFor(p.id, info.theme),
        theme: e.t,
        level: e.l,
        difficulty: e.d,
      };
    });
    words.sort((a, b) => (a.dir === b.dir ? a.num - b.num : a.dir === 'across' ? -1 : 1));
    const rowsOut = [];
    for (let r = 0; r < grid.rows; r++) {
      let line = '';
      for (let c = 0; c < grid.cols; c++) {
        const v = grid.cells[r * grid.cols + c];
        line += v < 0 ? '#' : Alphabet.letter(v);
      }
      rowsOut.push(line);
    }
    const bb = grid.bbox();
    const themeHits = info.theme ? words.filter((w) => lexicon.inTheme(lexicon.idOf(w.answer), info.theme)).length : 0;
    const avgDifficulty = words.reduce((s, w) => s + (w.difficulty || 0), 0) / (words.length || 1);
    return {
      version: 1,
      rows: grid.rows,
      cols: grid.cols,
      seed: info.seed,
      difficulty: info.difficulty,
      theme: info.theme,
      grid: rowsOut,
      words,
      goal: info.goal,
      strategy: info.strategy,
      stats: Object.assign({}, info.stats, {
        words: words.length,
        filled: grid.filled,
        crossings: grid.crossings,
        density: round(grid.density()),
        bboxDensity: round(grid.filled / Math.max(1, bb.h * bb.w)),
        checkedRatio: round(grid.filled ? grid.crossings / grid.filled : 0),
        avgDifficulty: round(avgDifficulty),
        themeShare: info.theme ? round(themeHits / (words.length || 1)) : null,
      }),
    };
  }

  function round(x) { return Math.round(x * 1000) / 1000; }

  return { generate, buildPuzzle, defaultTargets, DEFAULT_STRATEGY, objective, objectiveWords };
});
