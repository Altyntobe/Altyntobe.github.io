/**
 * game-state.js — ойын күйі: енгізілген әріптер, тексеру, көмек, аяқталу, ұпай.
 *
 * Интерфейстен тәуелсіз модуль (Node-та тестіленеді). Сөзжұмбақ объектісі —
 * generator.buildPuzzle() нәтижесі; ойын күйін JSON түрінде сақтап, қайта жүктеуге болады.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./alphabet.js'));
  else (root.SJ = root.SJ || {}).GameState = factory(root.SJ.Alphabet);
})(typeof self !== 'undefined' ? self : this, function (Alphabet) {
  'use strict';

  const DIFF_MULT = { easy: 1, medium: 1.5, hard: 2 };
  /** Көмек «бағасы» ұпаймен: әріп ашу, сөз ашу, тексеру. */
  const COST = { letter: 25, word: 80, check: 5 };

  class GameState {
    constructor(puzzle, saved) {
      this.puzzle = puzzle;
      this.rows = puzzle.rows;
      this.cols = puzzle.cols;
      const n = this.rows * this.cols;
      this.solution = new Array(n).fill('');
      for (let r = 0; r < this.rows; r++) {
        const row = [...puzzle.grid[r]];
        for (let c = 0; c < this.cols; c++) this.solution[r * this.cols + c] = row[c] === '#' ? '' : row[c];
      }
      this.entries = new Array(n).fill('');
      this.revealed = new Uint8Array(n);
      this.wrong = new Uint8Array(n);
      // Тексеруде қате шыққан не ашылған ұяшықтар: сөзді «қиналып тапқан» деп есептеуге (learner.js)
      this.missed = new Uint8Array(n);
      this.cellWords = Array.from({ length: n }, () => [-1, -1]);
      puzzle.words.forEach((w, i) => {
        const d = w.dir === 'across' ? 0 : 1;
        for (let k = 0; k < w.len; k++) {
          const r = w.r + (d ? k : 0);
          const c = w.c + (d ? 0 : k);
          this.cellWords[r * this.cols + c][d] = i;
        }
      });
      this.hints = { letters: 0, words: 0, checks: 0 };
      this.elapsedMs = 0;
      this.completed = false;
      if (saved) this._restore(saved);
    }

    idx(r, c) { return r * this.cols + c; }
    isOpen(k) { return this.solution[k] !== ''; }

    /** Сөздің ұяшық индекстері. */
    cellsOf(wordIndex) {
      const w = this.puzzle.words[wordIndex];
      const out = [];
      for (let k = 0; k < w.len; k++) out.push(this.idx(w.r + (w.dir === 'down' ? k : 0), w.c + (w.dir === 'across' ? k : 0)));
      return out;
    }

    /** Ұяшыққа әріп енгізу (ашылған әріпті өзгертуге болмайды). */
    set(k, ch) {
      if (!this.isOpen(k) || this.revealed[k] || this.completed) return false;
      const v = ch ? Alphabet.normalize(ch) : '';
      if (v && (v.length !== 1 || !Alphabet.isWord(v))) return false;
      this.entries[k] = v;
      this.wrong[k] = 0;
      return true;
    }

    wordDone(i) { return this.cellsOf(i).every((k) => this.entries[k] !== ''); }
    wordCorrect(i) { return this.cellsOf(i).every((k) => this.entries[k] === this.solution[k]); }

    /** Тексеру: қате әріптерді белгілейді; қайтарады — қате саны. */
    check(cells) {
      let bad = 0;
      for (const k of cells) {
        if (!this.isOpen(k) || !this.entries[k]) continue;
        if (this.entries[k] !== this.solution[k]) { this.wrong[k] = 1; this.missed[k] = 1; bad++; }
      }
      this.hints.checks++;
      return bad;
    }
    checkAll() { return this.check(this.allCells()); }

    /** Көмек: әріптерді ашу. */
    reveal(cells, kind) {
      let n = 0;
      for (const k of cells) {
        if (!this.isOpen(k) || this.revealed[k]) continue;
        if (this.entries[k] === this.solution[k]) continue;
        this.entries[k] = this.solution[k];
        this.revealed[k] = 1;
        this.missed[k] = 1;
        this.wrong[k] = 0;
        n++;
      }
      if (n) {
        if (kind === 'word') this.hints.words++;
        else this.hints.letters += n;
      }
      return n;
    }

    allCells() {
      const out = [];
      for (let k = 0; k < this.solution.length; k++) if (this.isOpen(k)) out.push(k);
      return out;
    }

    progress() {
      const cells = this.allCells();
      const filled = cells.filter((k) => this.entries[k]).length;
      return cells.length ? filled / cells.length : 0;
    }

    isSolved() { return this.allCells().every((k) => this.entries[k] === this.solution[k]); }

    /**
     * Әр сөздің нәтижесі (бейімделу үшін): ok — сөз көмексіз әрі қатесіз табылды;
     * сөздің бір әрпі ашылса не тексеруде қате шықса — ok: false.
     */
    wordOutcomes() {
      return this.puzzle.words.map((w, i) => ({
        w: w.answer,
        ok: this.cellsOf(i).every((k) => !this.missed[k] && this.entries[k] === this.solution[k]),
      }));
    }

    /**
     * Ұпай: әр дұрыс сөз үшін 10×ұзындық × деңгей коэффициенті, көмек пен уақыт үшін айыппұл.
     * Уақыт айыппұлы: тор ауданына қатысты «қалыпты» уақыттан асқан әр секунд үшін 1 ұпай.
     */
    score(timeMs) {
      const mult = DIFF_MULT[this.puzzle.difficulty] || 1.5;
      let base = 0;
      this.puzzle.words.forEach((w) => { base += 10 * w.len; });
      base = Math.round(base * mult);
      const par = this.allCells().length * 6; // секунд
      const overtime = Math.max(0, Math.round((timeMs || this.elapsedMs) / 1000) - par);
      const penalty = this.hints.letters * COST.letter + this.hints.words * COST.word + this.hints.checks * COST.check + overtime;
      return Math.max(0, base - penalty);
    }

    toJSON() {
      return {
        entries: this.entries.join('|'),
        revealed: Array.from(this.revealed).join(''),
        missed: Array.from(this.missed).join(''),
        hints: this.hints,
        elapsedMs: Math.round(this.elapsedMs),
        completed: this.completed,
      };
    }

    _restore(s) {
      if (typeof s.entries === 'string') {
        const e = s.entries.split('|');
        if (e.length === this.entries.length) {
          for (let k = 0; k < e.length; k++) if (this.isOpen(k) && (e[k] === '' || Alphabet.isWord(e[k]))) this.entries[k] = e[k];
        }
      }
      if (typeof s.revealed === 'string' && s.revealed.length === this.revealed.length) {
        for (let k = 0; k < s.revealed.length; k++) this.revealed[k] = s.revealed[k] === '1' ? 1 : 0;
      }
      if (typeof s.missed === 'string' && s.missed.length === this.missed.length) {
        for (let k = 0; k < s.missed.length; k++) this.missed[k] = s.missed[k] === '1' || this.revealed[k] ? 1 : 0;
      } else {
        for (let k = 0; k < this.missed.length; k++) this.missed[k] = this.revealed[k];
      }
      if (s.hints) {
        for (const key of ['letters', 'words', 'checks']) this.hints[key] = Math.max(0, Number(s.hints[key]) || 0);
      }
      this.elapsedMs = Math.max(0, Number(s.elapsedMs) || 0);
      this.completed = !!s.completed;
    }
  }

  return { GameState, COST, DIFF_MULT };
});
