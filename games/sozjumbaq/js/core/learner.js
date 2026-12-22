/**
 * learner.js — ойыншыға бейімделу: сөздерді аралықпен қайталау (Лейтнер қораптары).
 *
 * Әр сөз үшін ойыншының прогресі сақталады: b — қорап (0..5), n — кездесу саны,
 * ok/miss — көмексіз тапқан және қиналған реттер, last — соңғы кездескен күн,
 * due — келесі қайталау күні (күн нөмірі).
 *
 * Сөз көмексіз әрі қатесіз табылса, ол келесі қорапқа өтеді және қайталау аралығы
 * ұзарады (1, 3, 7, 16, 35 күн). Әрпі ашылса не тексеруде қате шықса, сөз 1-қорапқа
 * оралады және келесі сөзжұмбақта қайта шығады.
 *
 * Сөз іріктеуге (selector.js) жеке салмақ R(w) ∈ [−1, 1] беріледі:
 *   • қайталау мерзімі келген сөз — оң (мерзімі өткен сайын және қате көп болса — үлкен);
 *   • жуырда кездескен, әлі меңгерілмеген сөз — сәл теріс (бір сөзжұмбақта қайталамау үшін);
 *   • меңгерілген сөз — теріс (жаңа сөздерге орын беру үшін).
 * Нәтижесінде сөзжұмбақ ойыншының «әлсіз» сөздерін қайталатып, жаңа сөздерді біртіндеп қосады.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.SJ = root.SJ || {}).Learner = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Қорап бойынша қайталау аралығы, күн. */
  const INTERVALS = [0, 1, 3, 7, 16, 35];
  const MASTERED_BOX = 4;
  const MAX_BOX = INTERVALS.length - 1;

  /** Жергілікті уақыт бойынша күн нөмірі. */
  function dayIndex(t) {
    const ms = t === undefined ? Date.now() : t;
    const off = new Date(ms).getTimezoneOffset() * 60000;
    return Math.floor((ms - off) / 86400000);
  }

  function clean(p) {
    if (!p || typeof p !== 'object') return null;
    const num = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.floor(Number(v) || 0)));
    return {
      b: num(p.b, 0, MAX_BOX), n: num(p.n, 0, 1e6), ok: num(p.ok, 0, 1e6), miss: num(p.miss, 0, 1e6),
      last: num(p.last, 0, 1e7), due: num(p.due, 0, 1e7),
    };
  }

  /**
   * Сөзжұмбақ нәтижесін прогреске қосу.
   * outcomes — [{w, ok}], today — күн нөмірі. progress объектісі өзгертіліп, қайтарылады.
   */
  function update(progress, outcomes, today) {
    const day = today === undefined ? dayIndex() : today;
    for (const o of outcomes || []) {
      if (!o || typeof o.w !== 'string' || !o.w) continue;
      const p = clean(progress[o.w]) || { b: 0, n: 0, ok: 0, miss: 0, last: 0, due: 0 };
      p.n++;
      if (o.ok) {
        p.ok++;
        p.b = Math.min(MAX_BOX, p.b + 1);
        p.due = day + INTERVALS[p.b];
      } else {
        p.miss++;
        p.b = 1;
        p.due = day; // келесі сөзжұмбақта қайта шығады
      }
      p.last = day;
      progress[o.w] = p;
    }
    return progress;
  }

  /** Сөздің күйі: new — кездеспеген, due — қайталау керек, learning — үйреніп жүр, mastered — меңгерілді. */
  function status(p, today) {
    const q = clean(p);
    if (!q || !q.n) return 'new';
    const day = today === undefined ? dayIndex() : today;
    if (q.due <= day) return 'due';
    return q.b >= MASTERED_BOX ? 'mastered' : 'learning';
  }

  /** Жеке салмақ R(w) ∈ [−1, 1]. */
  function weight(p, today) {
    const q = clean(p);
    if (!q || !q.n) return 0;
    const day = today === undefined ? dayIndex() : today;
    if (q.due <= day) {
      const overdue = Math.min(1, (day - q.due) / 7);
      const hard = Math.min(1, q.miss / Math.max(1, q.n));
      return Math.min(1, 0.6 + 0.2 * overdue + 0.2 * hard);
    }
    if (q.b >= MASTERED_BOX) return -0.8;
    return q.last >= day ? -0.4 : -0.15;
  }

  /** Лексикон бойынша жеке салмақтар массиві (selector.js үшін). */
  function personalWeights(lexicon, progress, today) {
    const day = today === undefined ? dayIndex() : today;
    const out = new Float32Array(lexicon.size);
    let any = false;
    for (const w of Object.keys(progress || {})) {
      const id = lexicon.idOf(w);
      if (id < 0) continue;
      const v = weight(progress[w], day);
      if (v) { out[id] = v; any = true; }
    }
    return any ? out : null;
  }

  /** Қайталау мерзімі келген сөздер: алдымен мерзімі көбірек өткені және жиі қиналғаны. */
  function dueWords(progress, today, lexicon) {
    const day = today === undefined ? dayIndex() : today;
    const list = [];
    for (const w of Object.keys(progress || {})) {
      const q = clean(progress[w]);
      if (!q || !q.n || q.due > day) continue;
      if (lexicon && !lexicon.has(w)) continue;
      list.push({ w, overdue: day - q.due, miss: q.miss, b: q.b });
    }
    list.sort((a, b) => b.overdue - a.overdue || b.miss - a.miss || a.b - b.b || a.w.localeCompare(b.w));
    return list.map((x) => x.w);
  }

  /** Жиынтық көрсеткіштер (статистика беті үшін). */
  function summary(progress, today) {
    const day = today === undefined ? dayIndex() : today;
    const s = { seen: 0, mastered: 0, learning: 0, due: 0, ok: 0, total: 0 };
    for (const w of Object.keys(progress || {})) {
      const q = clean(progress[w]);
      if (!q || !q.n) continue;
      s.seen++;
      s.ok += q.ok;
      s.total += q.n;
      const st = status(q, day);
      if (st === 'due') s.due++;
      else if (st === 'mastered') s.mastered++;
      else s.learning++;
    }
    s.accuracy = s.total ? s.ok / s.total : 0;
    return s;
  }

  return { INTERVALS, MASTERED_BOX, dayIndex, update, status, weight, personalWeights, dueWords, summary, clean };
});
