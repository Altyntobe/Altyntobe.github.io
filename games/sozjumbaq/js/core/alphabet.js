/**
 * alphabet.js — қазақ кирилл әліпбиі және сөзді қалыпқа келтіру.
 *
 * Әліпби 42 әріптен тұрады. Әр әріпке 0..41 аралығындағы код беріледі: алгоритмдер
 * әріптердің өзімен емес, осы сандық кодтармен жұмыс істейді (жылдамырақ әрі жадқа үнемді).
 *
 * Ескі сөздіктерде латынның «i», «a», «o» т.б. әріптері кирилл әріптерімен шатасып
 * жазылған (көзге бірдей, ал компьютер үшін басқа таңба). normalize() оларды түзетеді.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.SJ = root.SJ || {}).Alphabet = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LETTERS = 'аәбвгғдеёжзийкқлмнңоөпрстуұүфхһцчшщъыіьэюя';
  const SIZE = LETTERS.length; // 42
  const CODE = new Map();
  for (let i = 0; i < SIZE; i++) CODE.set(LETTERS[i], i);

  /** Қазақ тіліне ғана тән 9 әріп. */
  const KAZAKH_SPECIFIC = new Set('әғқңөұүһі');
  /** Негізінен кірме сөздерде кездесетін әріптер. */
  const LOAN_LETTERS = new Set('вёфхцчщъьэюя');
  const VOWELS = new Set('аәеёиоөуұүыіэюя');

  /** Латын әріптері → көзге ұқсас кирилл әріптері. */
  const LATIN_TO_CYR = {
    a: 'а', c: 'с', e: 'е', i: 'і', o: 'о', p: 'р', x: 'х', y: 'у', k: 'к', h: 'һ',
    A: 'а', C: 'с', E: 'е', I: 'і', O: 'о', P: 'р', X: 'х', Y: 'у', K: 'к', H: 'һ',
    B: 'в', M: 'м', T: 'т',
  };

  /** Сөзді кіші әріпке келтіріп, латын «қос» әріптерін ауыстырады. */
  function normalize(word) {
    let out = '';
    for (const ch of String(word).trim()) out += LATIN_TO_CYR[ch] || ch;
    return out.toLocaleLowerCase('kk-KZ');
  }

  /** Сөз тек қазақ әліпбиі әріптерінен тұра ма. */
  function isWord(word) {
    if (!word) return false;
    for (const ch of word) if (!CODE.has(ch)) return false;
    return true;
  }

  /** Сөзді кодтар массивіне айналдыру. Әліпбиден тыс таңба болса — null. */
  function encode(word) {
    const out = new Uint8Array(word.length);
    for (let i = 0; i < word.length; i++) {
      const c = CODE.get(word[i]);
      if (c === undefined) return null;
      out[i] = c;
    }
    return out;
  }

  function decode(codes) {
    let s = '';
    for (const c of codes) s += LETTERS[c];
    return s;
  }

  function letter(code) { return LETTERS[code]; }
  function code(ch) { const c = CODE.get(ch); return c === undefined ? -1 : c; }

  /** Бас әріп (тор ұяшығында көрсету үшін). */
  function upper(ch) { return ch.toLocaleUpperCase('kk-KZ'); }

  return {
    LETTERS, SIZE, KAZAKH_SPECIFIC, LOAN_LETTERS, VOWELS,
    normalize, isWord, encode, decode, letter, code, upper,
  };
});
