/**
 * annealing.js — салыстыруға арналған базалық әдіс: имитациялық күйдіру (simulated annealing).
 *
 * ТЗ-да генетикалық алгоритм мен имитациялық күйдіру зерттеу бөлімінде салыстыру үшін аталған.
 * Бұл модуль сол салыстырудың екінші жағы: негізгі CSP генераторымен (generator.js) бірдей
 * тор ережелерін (grid.js), бірдей сөз іріктеуді (selector.js), бірдей маска индексін және
 * бірдей мақсат функциясын қолданады, тек іздеу әдісі басқа.
 *
 * Күй — торға орналастырылған сөздер жиыны. Әр қадамда екі жүрістің бірі жасалады:
 *   • қосу — кездейсоқ зәкір арқылы ережеге сай кездейсоқ сөз қою (қиылысы көп слотқа басымдық);
 *   • алу — кездейсоқ сөзді алып тастау (тор байланысты күйде қалуы тиіс).
 * Жаңа күй мақсат функциясы жақсарса әрқашан, нашарласа exp(Δ/T) ықтималдығымен қабылданады.
 * Температура T0-ден T1-ге дейін геометриялық түрде төмендейді (уақыт не жүріс бюджеті бойынша).
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./grid.js'), require('./pattern-index.js'), require('./selector.js'),
      require('./rng.js'), require('./generator.js'));
  } else {
    const SJ = root.SJ;
    SJ.Annealing = factory(SJ.Grid, SJ.PatternIndex, SJ.Selector, SJ.Rng, SJ.Generator);
  }
})(typeof self !== 'undefined' ? self : this, function (GridMod, PatternIndex, Selector, Rng, Generator) {
  'use strict';

  const { Grid, ACROSS, DOWN } = GridMod;
  const now = typeof performance !== 'undefined' && performance.now
    ? () => performance.now() : () => Date.now();

  const DEFAULTS = { t0: 0.02, t1: 0.0005, pAdd: 0.7, maxIters: Infinity };

  /** Толтырылған ұяшықтардың бір ғана байланысқан бөлік құрайтынын тексеру. */
  function connected(grid) {
    const n = grid.n;
    let start = -1;
    for (let k = 0; k < n; k++) if (grid.cells[k] >= 0) { start = k; break; }
    if (start < 0) return true;
    const seen = new Uint8Array(n);
    const stack = [start];
    seen[start] = 1;
    let count = 0;
    while (stack.length) {
      const k = stack.pop();
      count++;
      const r = (k / grid.cols) | 0;
      const c = k % grid.cols;
      const nb = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]];
      for (const [rr, cc] of nb) {
        if (!grid.inside(rr, cc)) continue;
        const j = rr * grid.cols + cc;
        if (!seen[j] && grid.cells[j] >= 0) { seen[j] = 1; stack.push(j); }
      }
    }
    return count === grid.filled;
  }

  /**
   * Сөз алынғаннан кейін тор ережеге сай ма: көршілес екі әріп бір сөзге тиесілі болуы тиіс
   * (алынған сөздің қиылыс ұяшықтары қатар тұрса, мағынасыз тізбек қалады).
   */
  function runsValid(grid) {
    const { rows, cols, cells, own } = grid;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const k = r * cols + c;
        if (cells[k] < 0) continue;
        if (c + 1 < cols && cells[k + 1] >= 0 && (own[ACROSS][k] < 0 || own[ACROSS][k] !== own[ACROSS][k + 1])) return false;
        if (r + 1 < rows && cells[k + cols] >= 0 && (own[DOWN][k] < 0 || own[DOWN][k] !== own[DOWN][k + cols])) return false;
      }
    }
    return true;
  }

  /** Сөздер тізімінен торды қайта құру (алу жүрісінен кейін). */
  function rebuild(rows, cols, placed) {
    const g = new Grid(rows, cols);
    for (const p of placed) g.place(p.id, p.codes, p.r, p.c, p.dir);
    return g;
  }

  function generate(lexicon, opts) {
    const o = Object.assign({ rows: 15, cols: 15, difficulty: 'medium', theme: null }, opts || {});
    const sa = Object.assign({}, DEFAULTS, o.anneal || {});
    const seed = o.seed === undefined ? Date.now() : o.seed;
    const targets = Generator.defaultTargets(o.rows, o.cols);
    const minWords = o.minWords || targets.minWords;
    const targetDensity = o.targetDensity || targets.targetDensity;
    const timeLimit = o.timeLimitMs || 3000;
    const minLen = o.minLen || 3;
    const maxLen = Math.min(o.maxLen || Math.max(o.rows, o.cols), Math.max(o.rows, o.cols));
    const t0 = now();
    const deadline = t0 + timeLimit;
    const rng = Rng.create(seed);

    const sel = Selector.select(lexicon, {
      difficulty: o.difficulty, theme: o.theme, maxLen, minLen, seed, recent: o.recent, poolSize: o.poolSize,
    });
    const tIndex0 = now();
    const index = PatternIndex.create(o.index || 'bitset', lexicon.words, sel.ids);
    const indexMs = now() - tIndex0;
    const used = new Uint8Array(lexicon.size);
    const stats = { attempts: 1, nodes: 0, backtracks: 0, queries: 0, indexMs, poolSize: sel.ids.length,
      iterations: 0, accepted: 0, removals: 0 };

    // Бастапқы күй: CSP генераторындағыдай ортаға қойылған ұзын сөз
    const seedMin = Math.max(minLen, Math.ceil(Math.max(o.rows, o.cols) * 0.45));
    const seedMax = Math.max(seedMin, Math.min(maxLen, Math.max(o.rows, o.cols) - 2));
    let seedIds = sel.ids.filter((id) => { const L = lexicon.codes(id).length; return L >= seedMin && L <= seedMax; });
    if (!seedIds.length) seedIds = sel.ids.slice();
    const pickFrom = seedIds.slice(0, Math.max(8, Math.ceil(seedIds.length * 0.15)));
    const sid = pickFrom[rng.int(pickFrom.length)];
    const scodes = lexicon.codes(sid);
    let grid = new Grid(o.rows, o.cols);
    if (rng.next() < 0.5) grid.place(sid, scodes, Math.floor(o.rows / 2), Math.floor((o.cols - scodes.length) / 2), ACROSS);
    else grid.place(sid, scodes, Math.floor((o.rows - scodes.length) / 2), Math.floor(o.cols / 2), DOWN);
    used[sid] = 1;

    let cur = Generator.objective(grid);
    let best = null;
    let bestObj = -Infinity;
    let bestMeets = false;
    const consider = () => {
      const meets = grid.placed.length >= minWords && grid.density() >= targetDensity;
      const obj = Generator.objective(grid);
      if ((meets && !bestMeets) || (meets === bestMeets && obj > bestObj)) {
        best = grid.snapshot();
        bestObj = obj;
        bestMeets = meets;
      }
      return meets;
    };
    consider();

    /** Қосу жүрісі: кездейсоқ зәкір, сол арқылы өтетін слоттардың кездейсоқ сөзі. */
    function tryAdd() {
      const anchors = grid.anchors();
      if (!anchors.length) return false;
      const a = anchors[rng.int(anchors.length)];
      const cands = [];
      let weightSum = 0;
      grid.spans(a, a.dir, minLen, maxLen, (span) => {
        stats.queries++;
        for (const id of index.query(span.pattern)) {
          if (used[id]) continue;
          const w = 1 + span.crossings;
          cands.push({ id, span, w });
          weightSum += w;
        }
      });
      if (!cands.length) return false;
      let x = rng.next() * weightSum;
      let pick = cands[cands.length - 1];
      for (const c of cands) { x -= c.w; if (x <= 0) { pick = c; break; } }
      grid.place(pick.id, lexicon.codes(pick.id), pick.span.r, pick.span.c, pick.span.dir);
      used[pick.id] = 1;
      stats.nodes++;
      return true;
    }

    /** Алу жүрісі: кездейсоқ сөзді алып, тор байланысты қалса — жаңа күй ретінде ұсыну. */
    function proposeRemove() {
      if (grid.placed.length < 2) return null;
      const i = rng.int(grid.placed.length);
      const rest = grid.placed.filter((_, j) => j !== i);
      const g2 = rebuild(o.rows, o.cols, rest);
      if (!runsValid(g2) || !connected(g2)) return null;
      return { g2, removed: grid.placed[i] };
    }

    while (stats.iterations < sa.maxIters) {
      if ((stats.iterations & 15) === 0 && now() > deadline) break;
      stats.iterations++;
      const progress = Math.min(1, (now() - t0) / timeLimit);
      const T = sa.t0 * Math.pow(sa.t1 / sa.t0, progress);
      if (rng.next() < sa.pAdd) {
        if (tryAdd()) {
          stats.accepted++;
          cur = Generator.objective(grid);
          if (consider()) break;
        }
      } else {
        const prop = proposeRemove();
        if (!prop) continue;
        const next = Generator.objective(prop.g2);
        const delta = next - cur;
        if (delta >= 0 || rng.next() < Math.exp(delta / T)) {
          used[prop.removed.id] = 0;
          grid = prop.g2;
          cur = next;
          stats.accepted++;
          stats.removals++;
          stats.backtracks++;
        }
      }
    }

    if (!best) return null;
    const raw = Grid.fromSnapshot(o.rows, o.cols, best, 0, 0);
    const bb = raw.bbox();
    const dr = Math.floor((o.rows - bb.h) / 2) - bb.r0;
    const dc = Math.floor((o.cols - bb.w) / 2) - bb.c0;
    const out = Grid.fromSnapshot(o.rows, o.cols, best, dr, dc);
    const timeMs = now() - t0;
    return Generator.buildPuzzle(lexicon, out, {
      rows: o.rows, cols: o.cols, seed, difficulty: o.difficulty || 'medium', theme: o.theme || null,
      goal: { minWords, targetDensity, met: bestMeets },
      stats: Object.assign(stats, { timeMs: Math.round(timeMs * 10) / 10 }),
      strategy: { method: 'anneal', t0: sa.t0, t1: sa.t1, pAdd: sa.pAdd, index: o.index || 'bitset' },
    });
  }

  return { generate, connected, runsValid, DEFAULTS };
});
