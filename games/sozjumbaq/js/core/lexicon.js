/**
 * lexicon.js — ойын сөздігі: сөздерді жүктеу, кодтау және іздеу.
 *
 * Деректер көзі — data/sozdik.js (scripts/build_lexicon.py жасайды). Әр жазба:
 *   w — сөз (лемма), c — анықтама (сұрақ), t — тақырып коды, l — сараптамалық деңгей (1..3),
 *   d — қиындық бағасы [0..1], x — қиылысу көрсеткіші [0..1], f — корпустағы жиілік,
 *   v — негізгі сөздікте расталған (1/0), s — қай сөздікте бар (1 — slv_lemm, 2 — Apertium),
 *   alt — басқа тақырыптағы балама анықтамалар (бар болса).
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./alphabet.js'));
  else (root.SJ = root.SJ || {}).Lexicon = factory(root.SJ.Alphabet);
})(typeof self !== 'undefined' ? self : this, function (Alphabet) {
  'use strict';

  class Lexicon {
    /**
     * data — {meta, words:[...]} пішіміндегі сөздік. Әліпбиден тыс таңбасы бар немесе
     * meta.minLen (әдепкіде 3) әріптен қысқа жазбалар қабылданбайды.
     */
    constructor(data) {
      this.meta = (data && data.meta) || {};
      this.themes = this.meta.themes || {};
      this.entries = [];
      this.words = [];
      this.byWord = new Map();
      const minLen = this.meta.minLen || 3;
      for (const raw of (data && data.words) || []) {
        const w = Alphabet.normalize(raw.w);
        if (w.length < minLen || this.byWord.has(w)) continue;
        const codes = Alphabet.encode(w);
        if (!codes) continue;
        const entry = Object.assign({}, raw, { w });
        const id = this.entries.length;
        this.entries.push(entry);
        this.words.push({ codes, entry });
        this.byWord.set(w, id);
      }
      this.letterFreq = this.meta.letterFreq || null;
    }

    /** Тек сөздер тізімінен (анықтамасыз) лексикон жасау — зерттеу эксперименттері үшін. */
    static fromWordList(list, meta) {
      return new Lexicon({
        meta: meta || {},
        words: list.map((w) => ({ w, c: '', t: '', l: 2, d: 0.5, x: 0.5, f: 0, v: 1, s: 1 })),
      });
    }

    get size() { return this.entries.length; }
    entry(id) { return this.entries[id]; }
    codes(id) { return this.words[id].codes; }
    idOf(word) { const id = this.byWord.get(Alphabet.normalize(word)); return id === undefined ? -1 : id; }
    has(word) { return this.byWord.has(Alphabet.normalize(word)); }

    /** Сөздің берілген тақырыпқа қатысы (негізгі немесе балама анықтамасы бойынша). */
    inTheme(id, theme) {
      if (!theme) return false;
      const e = this.entries[id];
      if (e.t === theme) return true;
      return !!(e.alt && e.alt.some((a) => a.t === theme));
    }

    /** Сөзге тақырыпқа лайық анықтама таңдау. */
    clueFor(id, theme) {
      const e = this.entries[id];
      if (theme && e.t !== theme && e.alt) {
        const a = e.alt.find((x) => x.t === theme);
        if (a) return a.c;
      }
      return e.c;
    }

    /** Сөздердің тақырыптар бойынша саны. */
    themeCounts() {
      const out = {};
      for (const e of this.entries) {
        out[e.t] = (out[e.t] || 0) + 1;
        if (e.alt) for (const a of e.alt) out[a.t] = (out[a.t] || 0) + 1;
      }
      return out;
    }

    /** Әріптердің салыстырмалы жиілігі (метадеректе болмаса — сөздіктің өзінен есептеледі). */
    letterFrequency() {
      if (this._lf) return this._lf;
      const lf = new Float64Array(Alphabet.SIZE);
      if (this.letterFreq) {
        for (let i = 0; i < Alphabet.SIZE; i++) lf[i] = this.letterFreq[Alphabet.LETTERS[i]] || 0;
      } else {
        let total = 0;
        for (const { codes } of this.words) for (const c of codes) { lf[c]++; total++; }
        for (let i = 0; i < lf.length; i++) lf[i] /= total || 1;
      }
      this._lf = lf;
      return lf;
    }
  }

  return { Lexicon };
});
