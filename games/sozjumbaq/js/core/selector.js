/**
 * selector.js — сөздерді автоматты іріктеу алгоритмі.
 *
 * Әр сөзге көпкритерийлі ұпай беріледі:
 *
 *   S(w) = α·F(w) + β·T(w) + γ·X(w) + δ·Lfit(w) + τ·G
 *
 *   F — қиындыққа сәйкестік: exp(−(d(w) − d*)² / 2σ²), d* — деңгейдің мақсатты қиындығы;
 *   T — тақырыпқа тиесілілік (тақырып таңдалса 1/0);
 *   X — қиылысу көрсеткіші: сөз әріптерінің қазақ лексиконындағы орташа жиілігі
 *       (жиі әріптерден тұратын сөз басқа сөздермен оңай қиылысады);
 *   Lfit — ұзындықтың тор өлшеміне сәйкестігі;
 *   G — Гумбель шуы (әр ойында әртүрлі сөздер шығуы үшін), τ — «температура»;
 *   соңғы ойындарда шыққан сөздерге айыппұл қосылады (қайталанбаушылық).
 *
 *   Бейімделу режимінде ойыншының жеке прогресі тағы бір мүше қосады: ρ·R(w), мұндағы
 *   R(w) ∈ [−1, 1] — қайталау қажеттілігі (learner.js): қайталау мерзімі келген сөз — оң,
 *   меңгерілген сөз — теріс. Бұл мүше тек opts.personal берілгенде есептеледі.
 *
 * Шығысы — ұпай бойынша сұрыпталған кандидаттар пулы. Генератор сөз таңдағанда осы
 * ұпайды қолданады, сондықтан тақырып пен қиындық торға тікелей әсер етеді.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rng.js'));
  else (root.SJ = root.SJ || {}).Selector = factory(root.SJ.Rng);
})(typeof self !== 'undefined' ? self : this, function (Rng) {
  'use strict';

  /** Қиындық деңгейлері: мақсатты қиындық d*, шашырау σ және ең үлкен сараптамалық деңгей. */
  const LEVELS = {
    easy: { name: 'Жеңіл', target: 0.18, sigma: 0.16, maxExpert: 2 },
    medium: { name: 'Орта', target: 0.38, sigma: 0.18, maxExpert: 3 },
    hard: { name: 'Қиын', target: 0.6, sigma: 0.2, maxExpert: 3 },
  };

  const DEFAULT_WEIGHTS = { fit: 1.6, theme: 1.4, cross: 0.8, length: 0.5, temperature: 0.35, recent: 2.0, review: 1.5 };

  function lengthFit(len, maxLen) {
    const ideal = Math.min(8, Math.max(4, Math.round(maxLen * 0.45)));
    return Math.max(0, 1 - Math.abs(len - ideal) / Math.max(4, maxLen));
  }

  /**
   * opts: {difficulty, theme, maxLen, minLen, seed, recent:Set(сөз), weights, poolSize, themeOnly,
   *        personal: Float32Array(lexicon.size) — жеке қайталау салмағы R(w)}
   * Қайтарады: {ids, score: Float64Array(lexicon.size), norm: Float64Array} — norm ∈ [0,1].
   */
  function select(lexicon, opts) {
    const o = opts || {};
    const level = LEVELS[o.difficulty] || LEVELS.medium;
    const W = Object.assign({}, DEFAULT_WEIGHTS, o.weights || {});
    const rng = Rng.create(o.seed === undefined ? Date.now() : o.seed);
    const maxLen = o.maxLen || 15;
    const minLen = o.minLen || 3;
    const recent = o.recent || null;
    const personal = o.personal || null;
    const n = lexicon.size;
    const score = new Float64Array(n).fill(-Infinity);
    const ids = [];
    for (let id = 0; id < n; id++) {
      const e = lexicon.entry(id);
      const L = lexicon.codes(id).length;
      if (L < minLen || L > maxLen) continue;
      if (e.l > level.maxExpert) continue;
      const inTheme = lexicon.inTheme(id, o.theme);
      if (o.themeOnly && o.theme && !inTheme) continue;
      const d = typeof e.d === 'number' ? e.d : 0.5;
      const fit = Math.exp(-((d - level.target) ** 2) / (2 * level.sigma * level.sigma));
      const x = typeof e.x === 'number' ? Math.min(1, Math.max(0, (e.x - 0.3) / 0.5)) : 0.5;
      let s = W.fit * fit + W.theme * (inTheme ? 1 : 0) + W.cross * x + W.length * lengthFit(L, maxLen);
      if (W.temperature > 0) s += W.temperature * rng.gumbel();
      if (recent && recent.has(e.w)) s -= W.recent;
      if (personal && personal[id]) s += W.review * personal[id];
      score[id] = s;
      ids.push(id);
    }
    ids.sort((a, b) => score[b] - score[a]);
    const pool = o.poolSize ? ids.slice(0, o.poolSize) : ids;
    let lo = Infinity, hi = -Infinity;
    for (const id of pool) { if (score[id] < lo) lo = score[id]; if (score[id] > hi) hi = score[id]; }
    const norm = new Float64Array(n);
    const span = hi - lo || 1;
    for (const id of pool) norm[id] = (score[id] - lo) / span;
    return { ids: pool, score, norm, level };
  }

  /** Сөз ұпайының құрамдас бөліктері (зертхана мен зерттеу бөлімі үшін түсіндірме). */
  function explain(lexicon, id, opts) {
    const o = opts || {};
    const level = LEVELS[o.difficulty] || LEVELS.medium;
    const W = Object.assign({}, DEFAULT_WEIGHTS, o.weights || {});
    const e = lexicon.entry(id);
    const L = lexicon.codes(id).length;
    const d = typeof e.d === 'number' ? e.d : 0.5;
    const fit = Math.exp(-((d - level.target) ** 2) / (2 * level.sigma * level.sigma));
    const x = typeof e.x === 'number' ? Math.min(1, Math.max(0, (e.x - 0.3) / 0.5)) : 0.5;
    const theme = lexicon.inTheme(id, o.theme) ? 1 : 0;
    const len = lengthFit(L, o.maxLen || 15);
    const review = o.personal ? W.review * (o.personal[id] || 0) : 0;
    return {
      fit: W.fit * fit, theme: W.theme * theme, cross: W.cross * x, length: W.length * len, review,
      total: W.fit * fit + W.theme * theme + W.cross * x + W.length * len + review,
    };
  }

  return { select, explain, LEVELS, DEFAULT_WEIGHTS, lengthFit };
});
