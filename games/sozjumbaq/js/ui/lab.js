/**
 * lab.js — алгоритм зертханасы: генерация параметрлері, орналастыру реті, стратегияларды салыстыру.
 */
(function (root) {
  'use strict';
  const SJ = (root.SJ = root.SJ || {});
  const { $, el, toast, DIFF_NAMES } = SJ.Fx;

  let last = null;
  let animTimer = null;
  let comparing = false;

  const ANCHOR_NAMES = { mrv: 'MRV — ең көп шектелген', max: 'Ең көп мүмкіндікті', random: 'Кездейсоқ', order: 'Жол бойымен' };
  const INDEX_NAMES = { bitset: 'Битсет', trie: 'Trie', scan: 'Толық қарау' };

  function readForm() {
    const f = $('#labForm');
    const fd = new FormData(f);
    const seedRaw = String(fd.get('seed') || '').trim();
    return {
      size: Number(fd.get('size')),
      difficulty: String(fd.get('difficulty')),
      theme: String(fd.get('theme') || '') || null,
      seed: seedRaw === '' ? Date.now() % 1000000 : (Number.isFinite(Number(seedRaw)) ? Number(seedRaw) : seedRaw),
      targetDensity: Number(fd.get('density')),
      method: String(fd.get('method') || 'csp'),
      strategy: {
        anchor: String(fd.get('anchor')),
        value: String(fd.get('value')),
        index: String(fd.get('index')),
        maxBacktracks: f.querySelector('[name="backtrack"]').checked ? 250 : 0,
        restarts: f.querySelector('[name="restarts"]').checked,
      },
    };
  }

  function run(params) {
    const common = {
      rows: params.size, cols: params.size, difficulty: params.difficulty, theme: params.theme,
      seed: params.seed, targetDensity: params.targetDensity, timeLimitMs: params.size >= 21 ? 15000 : 5000,
    };
    if (params.method === 'anneal') {
      return SJ.Annealing.generate(SJ.app.lexicon, Object.assign(common, { index: params.strategy.index }));
    }
    return SJ.Generator.generate(SJ.app.lexicon, Object.assign(common, { strategy: params.strategy }));
  }

  function drawBoard(p, upto) {
    const box = $('#labBoard');
    box.textContent = '';
    box.style.setProperty('--n', p.cols);
    const owners = new Map();
    p.words.forEach((w) => {
      for (let k = 0; k < w.len; k++) {
        const key = (w.r + (w.dir === 'down' ? k : 0)) * p.cols + (w.c + (w.dir === 'across' ? k : 0));
        const prev = owners.get(key);
        owners.set(key, prev === undefined ? w.order : Math.min(prev, w.order));
      }
    });
    const starts = new Map();
    p.words.forEach((w) => { if (upto === undefined || w.order <= upto) starts.set(w.r * p.cols + w.c, w.num); });
    for (let r = 0; r < p.rows; r++) {
      const row = [...p.grid[r]];
      for (let c = 0; c < p.cols; c++) {
        const k = r * p.cols + c;
        const first = owners.get(k);
        if (row[c] === '#' || (upto !== undefined && first > upto)) { box.appendChild(el('div', { class: 'cell void' })); continue; }
        const isNew = upto !== undefined && p.words.some((w) => w.order === upto && covers(w, r, c));
        box.appendChild(el('div', { class: 'cell open' + (isNew ? ' new' : '') }, [
          starts.has(k) ? el('span', { class: 'num', text: starts.get(k) }) : null,
          el('span', { class: 'ch', text: SJ.Alphabet.upper(row[c]) }),
        ]));
      }
    }
  }

  function covers(w, r, c) {
    if (w.dir === 'across') return r === w.r && c >= w.c && c < w.c + w.len;
    return c === w.c && r >= w.r && r < w.r + w.len;
  }

  function showStats(p) {
    const s = p.stats;
    const box = $('#labStats');
    box.textContent = '';
    const isSA = p.strategy && p.strategy.method === 'anneal';
    const rows = [
      ['Әдіс', isSA ? 'Имитациялық күйдіру' : 'CSP + артқа қайту'],
      ['Уақыт', `${s.timeMs} мс`],
      ['Сөз саны', s.words],
      ['Тығыздық', `${Math.round(s.density * 1000) / 10} %`],
      ['Аймақ тығыздығы', `${Math.round(s.bboxDensity * 1000) / 10} %`],
      ['Қиылыс үлесі', `${Math.round(s.checkedRatio * 1000) / 10} %`],
      ['Орташа қиындық', s.avgDifficulty],
      ['Түйіндер', s.nodes],
      [isSA ? 'Алынған сөздер' : 'Артқа қайту', s.backtracks],
      isSA ? ['Итерациялар', s.iterations] : ['Әрекеттер (restart)', s.attempts],
      ['Маска сұраныстары', s.queries],
      ['Индекс құру', `${Math.round(s.indexMs * 10) / 10} мс`],
      ['Кандидаттар пулы', s.poolSize],
      ['Мақсат', p.goal.met ? 'орындалды' : 'ішінара'],
    ];
    if (s.themeShare !== null) rows.push(['Тақырып үлесі', `${Math.round(s.themeShare * 100)} %`]);
    const v = SJ.Validator.validate(p, SJ.app.lexicon);
    rows.push(['Тексергіш', v.ok ? 'қатесіз' : `${v.errors.length} қате`]);
    for (const [k, val] of rows) box.appendChild(el('div', {}, [el('span', { text: k }), el('b', { text: val })]));
  }

  function showSelection(params) {
    const lex = SJ.app.lexicon;
    const opts = { difficulty: params.difficulty, theme: params.theme, maxLen: params.size, seed: params.seed };
    const sel = SJ.Selector.select(lex, Object.assign({ poolSize: 25 }, opts));
    const t = $('#labSelect');
    t.textContent = '';
    t.appendChild(el('tr', {}, ['Сөз', 'Қиындық', 'Тақырып', 'Қиылысу', 'Ұзындық', 'Шу', 'Барлығы'].map((h, i) => el('th', { class: i ? 'num' : '', text: h }))));
    for (const id of sel.ids) {
      const x = SJ.Selector.explain(lex, id, opts);
      t.appendChild(el('tr', {}, [
        el('td', { text: lex.entry(id).w }),
        el('td', { class: 'num', text: x.fit.toFixed(2) }),
        el('td', { class: 'num', text: x.theme.toFixed(2) }),
        el('td', { class: 'num', text: x.cross.toFixed(2) }),
        el('td', { class: 'num', text: x.length.toFixed(2) }),
        el('td', { class: 'num', text: (sel.score[id] - x.total).toFixed(2) }),
        el('td', { class: 'num', text: sel.score[id].toFixed(2) }),
      ]));
    }
  }

  function generateNow() {
    clearInterval(animTimer);
    const params = readForm();
    SJ.Fx.busy(true);
    setTimeout(() => {
      const p = run(params);
      SJ.Fx.busy(false);
      if (!p) { toast('Сөзжұмбақ құрылмады'); return; }
      last = p;
      drawBoard(p);
      showStats(p);
      showSelection(params);
      $('#labPlay').disabled = false;
    }, 30);
  }

  function animate() {
    if (!last) { generateNow(); setTimeout(animate, 400); return; }
    clearInterval(animTimer);
    let step = 0;
    const total = last.words.length;
    drawBoard(last, 0);
    animTimer = setInterval(() => {
      step++;
      if (step >= total) { clearInterval(animTimer); drawBoard(last); return; }
      drawBoard(last, step);
    }, 260);
  }

  /** Стратегияларды салыстыру: бірдей seed жиынында әр стратегия бойынша N генерация. */
  async function compare() {
    if (comparing) return;
    comparing = true;
    const params = readForm();
    const N = 10;
    const variants = [
      { label: ANCHOR_NAMES.mrv, strategy: { anchor: 'mrv' } },
      { label: ANCHOR_NAMES.max, strategy: { anchor: 'max' } },
      { label: ANCHOR_NAMES.random, strategy: { anchor: 'random' } },
      { label: ANCHOR_NAMES.order, strategy: { anchor: 'order' } },
      { label: 'MRV, кездейсоқ мән реті', strategy: { anchor: 'mrv', value: 'random' } },
      { label: 'MRV, артқа қайтусыз', strategy: { anchor: 'mrv', maxBacktracks: 0, restarts: false } },
      { label: `MRV + ${INDEX_NAMES.trie}`, strategy: { anchor: 'mrv', index: 'trie' } },
      { label: `MRV + ${INDEX_NAMES.scan}`, strategy: { anchor: 'mrv', index: 'scan' } },
      { label: 'Имитациялық күйдіру (SA)', method: 'anneal' },
    ];
    $('#labCompareCard').classList.remove('hidden');
    const t = $('#labCompareTable');
    const note = $('#labCompareNote');
    note.textContent = `${params.size}×${params.size}, ${DIFF_NAMES[params.difficulty]}, әр стратегия ${N} seed бойынша, уақыт шегі 3 с.`;
    t.textContent = '';
    t.appendChild(el('tr', {}, ['Стратегия', 'Мақсатқа жету', 'Тығыздық', 'Сөз', 'Уақыт, мс', 'Түйін', 'Артқа қайту'].map((h, i) => el('th', { class: i ? 'num' : '', text: h }))));
    for (const v of variants) {
      const res = { met: 0, density: 0, words: 0, time: 0, nodes: 0, back: 0 };
      for (let s = 1; s <= N; s++) {
        await new Promise((r) => setTimeout(r, 0));
        const gen = v.method === 'anneal' ? SJ.Annealing.generate : SJ.Generator.generate;
        const p = gen(SJ.app.lexicon, {
          rows: params.size, cols: params.size, difficulty: params.difficulty, theme: params.theme, seed: s,
          targetDensity: params.targetDensity, timeLimitMs: 3000, strategy: v.strategy,
        });
        if (!p) continue;
        if (p.goal.met) res.met++;
        res.density += p.stats.density; res.words += p.stats.words; res.time += p.stats.timeMs;
        res.nodes += p.stats.nodes; res.back += p.stats.backtracks;
      }
      t.appendChild(el('tr', {}, [
        el('td', { text: v.label }),
        el('td', { class: 'num', text: `${Math.round((res.met / N) * 100)} %` }),
        el('td', { class: 'num', text: `${((res.density / N) * 100).toFixed(1)} %` }),
        el('td', { class: 'num', text: (res.words / N).toFixed(1) }),
        el('td', { class: 'num', text: (res.time / N).toFixed(0) }),
        el('td', { class: 'num', text: (res.nodes / N).toFixed(0) }),
        el('td', { class: 'num', text: (res.back / N).toFixed(0) }),
      ]));
    }
    comparing = false;
  }

  function init() {
    const sel = $('#labTheme');
    const lex = SJ.app.lexicon;
    Object.entries(lex.themes).sort((a, b) => a[1].localeCompare(b[1], 'kk'))
      .forEach(([code, name]) => sel.appendChild(el('option', { value: code, text: name })));
    $('#labForm').addEventListener('submit', (e) => { e.preventDefault(); generateNow(); });
    $('#labAnimate').addEventListener('click', animate);
    $('#labCompare').addEventListener('click', compare);
    $('#labPlay').addEventListener('click', () => { if (last) SJ.app.playPuzzle(last); });
  }

  function enter() { if (!last) generateNow(); }

  SJ.Lab = { init, enter };
})(typeof self !== 'undefined' ? self : this);
