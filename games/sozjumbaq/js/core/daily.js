/**
 * daily.js — «Күннің сөзжұмбағы»: күнге қарай анықталатын параметрлер.
 *
 * Браузер мен сервер бір функцияны қолданады, ал генерация түйіндер лимитімен
 * (уақытқа тәуелсіз) жүреді — сондықтан бір күні барлық ойыншыға дәл бірдей тор шығады.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.SJ = root.SJ || {}).Daily = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Детерминді генерация баптаулары. */
  const DETERMINISTIC = { maxNodes: 20000, timeLimitMs: 60000 };
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function today(d) {
    const x = d || new Date();
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  }

  /** Апта күніне қарай деңгей, күн нөміріне қарай тақырып (кемінде 50 сөзі бар тақырыптар). */
  function params(dateStr, lexicon) {
    const date = DATE_RE.test(dateStr || '') ? dateStr : today();
    const dayNo = Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
    const weekday = new Date(date + 'T00:00:00Z').getUTCDay();
    const difficulty = ['medium', 'easy', 'easy', 'medium', 'medium', 'hard', 'hard'][weekday];
    const counts = lexicon.themeCounts();
    const themes = Object.keys(lexicon.themes).filter((t) => (counts[t] || 0) >= 50).sort();
    const theme = themes.length ? themes[dayNo % themes.length] : null;
    return { date, size: 15, difficulty, theme, seed: `kun-${date}` };
  }

  function generatorOptions(p) {
    return Object.assign({ rows: p.size, cols: p.size, difficulty: p.difficulty, theme: p.theme, seed: p.seed }, DETERMINISTIC);
  }

  return { params, generatorOptions, today, DETERMINISTIC, DATE_RE };
});
