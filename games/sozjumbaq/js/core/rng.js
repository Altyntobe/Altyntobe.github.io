/**
 * rng.js — қайталанатын (seed арқылы басқарылатын) кездейсоқ сандар генераторы.
 *
 * Эксперименттер мен «күнделікті сөзжұмбақ» бірдей seed бойынша бірдей нәтиже беруі керек,
 * сондықтан Math.random() орнына mulberry32 алгоритмі қолданылады.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.SJ = root.SJ || {}).Rng = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Жолды 32 биттік seed санына айналдыру (FNV-1a). */
  function hashSeed(value) {
    const s = String(value);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  function create(seed) {
    let a = (typeof seed === 'number' ? seed : hashSeed(seed)) >>> 0;
    if (a === 0) a = 0x9e3779b9;
    function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return {
      next,
      /** [0, n) аралығындағы бүтін сан. */
      int(n) { return Math.floor(next() * n); },
      /** Массивті орнында араластыру (Фишер–Йейтс). */
      shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
        }
        return arr;
      },
      /** Гумбель шуы: салмақтарға кездейсоқтық қосу (әртүрлілік үшін). */
      gumbel() { return -Math.log(-Math.log(next() * 0.999999 + 0.0000005)); },
    };
  }

  return { create, hashSeed };
});
