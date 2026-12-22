/**
 * validator.js — генерацияланған сөзжұмбақтың дұрыстығын тәуелсіз тексеру.
 *
 * Тексергіш генератордың ішкі құрылымдарын қолданбайды: тек дайын сөзжұмбақ объектісін
 * (тор жолдары + сөздер тізімі) және сөздікті алады. Тексерілетін шарттар (ТЗ, «Сынақ»):
 *   1) әр сөз тор ішінде және тордағы әріптермен сәйкес келеді;
 *   2) әр сөз сөздікте бар және оның анықтамасы бар;
 *   3) бір сөз екі рет қолданылмайды;
 *   4) тордағы әр 2+ әріптік көлденең/тік тізбек — тізімдегі сөз (мағынасыз тізбек жоқ);
 *   5) әр толтырылған ұяшық кемінде бір сөзге тиесілі;
 *   6) барлық сөз бір-бірімен байланысқан (тор бір бөліктен тұрады);
 *   7) нөмірлеу дұрыс: нөмір сөздің бастапқы ұяшығына сәйкес, жол бойымен өседі.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./alphabet.js'));
  else (root.SJ = root.SJ || {}).Validator = factory(root.SJ.Alphabet);
})(typeof self !== 'undefined' ? self : this, function (Alphabet) {
  'use strict';

  /**
   * puzzle — generator.buildPuzzle() нәтижесі; lexicon — Lexicon (берілмесе 2-шарт тексерілмейді).
   * Қайтарады: {ok, errors:[...], checks:{...}}.
   */
  function validate(puzzle, lexicon) {
    const errors = [];
    const R = puzzle.rows;
    const C = puzzle.cols;
    const g = puzzle.grid;
    const cell = (r, c) => (r >= 0 && c >= 0 && r < R && c < C ? g[r][c] : '#');
    if (!Array.isArray(g) || g.length !== R || g.some((row) => [...row].length !== C)) {
      return { ok: false, errors: ['Тор өлшемі сәйкес емес'], checks: {} };
    }
    const cover = Array.from({ length: R }, () => new Array(C).fill(0));
    const seen = new Set();
    const byKey = new Map();

    puzzle.words.forEach((w, i) => {
      const dr = w.dir === 'down' ? 1 : 0;
      const dc = w.dir === 'across' ? 1 : 0;
      const ans = Alphabet.normalize(w.answer);
      if (ans.length !== w.len) errors.push(`${w.num}${w.dir}: ұзындық сәйкес емес`);
      for (let k = 0; k < w.len; k++) {
        const r = w.r + dr * k;
        const c = w.c + dc * k;
        if (cell(r, c) !== ans[k]) {
          errors.push(`${w.num} ${w.dir}: (${r},${c}) ұяшығында «${cell(r, c)}», күтілгені «${ans[k]}»`);
        } else {
          cover[r][c]++;
        }
      }
      if (cell(w.r - dr, w.c - dc) !== '#') errors.push(`${ans}: сөздің алдындағы ұяшық бос емес`);
      if (cell(w.r + dr * w.len, w.c + dc * w.len) !== '#') errors.push(`${ans}: сөздің соңындағы ұяшық бос емес`);
      if (seen.has(ans)) errors.push(`«${ans}» сөзі қайталанған`);
      seen.add(ans);
      if (lexicon) {
        const id = lexicon.idOf(ans);
        if (id < 0) errors.push(`«${ans}» сөздікте жоқ`);
        else if (!lexicon.entry(id).c) errors.push(`«${ans}» сөзінің анықтамасы жоқ`);
      }
      if (!w.clue || !String(w.clue).trim()) errors.push(`«${ans}»: анықтама бос`);
      byKey.set(`${w.dir}:${w.r}:${w.c}`, i);
    });

    // 4) Тордағы барлық 2+ әріптік тізбек сөз тізімінде бар ма
    let runs = 0;
    for (const dir of ['across', 'down']) {
      const outer = dir === 'across' ? R : C;
      const inner = dir === 'across' ? C : R;
      for (let a = 0; a < outer; a++) {
        let b = 0;
        while (b < inner) {
          const at = (x) => (dir === 'across' ? cell(a, x) : cell(x, a));
          if (at(b) === '#') { b++; continue; }
          let e = b;
          while (e + 1 < inner && at(e + 1) !== '#') e++;
          if (e > b) {
            runs++;
            const r = dir === 'across' ? a : b;
            const c = dir === 'across' ? b : a;
            const i = byKey.get(`${dir}:${r}:${c}`);
            if (i === undefined || puzzle.words[i].len !== e - b + 1) {
              let s = '';
              for (let x = b; x <= e; x++) s += at(x);
              errors.push(`Тізімде жоқ тізбек: «${s}» (${dir}, ${r},${c})`);
            }
          }
          b = e + 1;
        }
      }
    }

    // 5) Әр толтырылған ұяшық бір сөзге тиесілі
    let filled = 0;
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        if (g[r][c] === '#') continue;
        filled++;
        if (!cover[r][c]) errors.push(`(${r},${c}) ұяшығы ешбір сөзге тиесілі емес`);
      }
    }

    // 6) Байланыстылық: сөздердің қиылыс графы бір компоненттен тұрады
    const n = puzzle.words.length;
    const owner = new Map();
    const parent = Array.from({ length: n }, (_, i) => i);
    const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    puzzle.words.forEach((w, i) => {
      const dr = w.dir === 'down' ? 1 : 0;
      const dc = w.dir === 'across' ? 1 : 0;
      for (let k = 0; k < w.len; k++) {
        const key = (w.r + dr * k) * C + (w.c + dc * k);
        if (owner.has(key)) parent[find(i)] = find(owner.get(key));
        else owner.set(key, i);
      }
    });
    const comps = new Set();
    for (let i = 0; i < n; i++) comps.add(find(i));
    if (n && comps.size !== 1) errors.push(`Тор ${comps.size} бөлікке бөлінген`);

    // 7) Нөмірлеу
    const starts = [];
    for (const w of puzzle.words) starts.push([w.r * C + w.c, w.num]);
    starts.sort((a, b) => a[0] - b[0]);
    let expect = 0;
    let prevKey = -1;
    for (const [key, num] of starts) {
      if (key !== prevKey) { expect++; prevKey = key; }
      if (num !== expect) { errors.push('Нөмірлеу реті бұзылған'); break; }
    }

    return {
      ok: errors.length === 0,
      errors,
      checks: { words: n, runs, filled, components: comps.size, density: filled / (R * C) },
    };
  }

  return { validate };
});
