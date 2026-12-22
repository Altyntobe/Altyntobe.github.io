/**
 * grid.js — сөзжұмбақ торы және сөз орналастыру ережелері.
 *
 * Тор — rows×cols ұяшықтан тұратын тікбұрыш. Әр ұяшықта әріп коды (0..41) немесе -1 (бос).
 * Әр ұяшық үшін екі «иесі» сақталады: оны көлденең (dir=0) және тік (dir=1) бағытта
 * қамтитын сөздің нөмірі. Екі иесі бар ұяшық — қиылыс (тексерілетін әріп).
 *
 * Сөзжұмбақ ережелері (классикалық еркін пішінді сөзжұмбақ):
 *   1) сөз тордан шықпайды;
 *   2) сөздің алдындағы және соңындағы ұяшық бос (сөздер бір-біріне жалғаспайды);
 *   3) бос ұяшыққа әріп қойылса, оның көлденең бағыттағы көршілері бос болуы керек —
 *      әйтпесе мағынасыз әріп тізбегі пайда болады;
 *   4) толтырылған ұяшық тек қиылыс ретінде қолданылады: әрпі сәйкес келуі және сол
 *      бағытта басқа сөзге тиесілі болмауы тиіс;
 *   5) алғашқы сөзден басқа әр сөз кемінде бір қиылыс құрады (тор байланысқан болады).
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.SJ = root.SJ || {}).Grid = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ACROSS = 0;
  const DOWN = 1;

  class Grid {
    constructor(rows, cols) {
      this.rows = rows;
      this.cols = cols;
      this.n = rows * cols;
      this.cells = new Int8Array(this.n).fill(-1);
      this.own = [new Int16Array(this.n).fill(-1), new Int16Array(this.n).fill(-1)];
      this.placed = [];
      this.filled = 0;
      this.crossings = 0;
    }

    idx(r, c) { return r * this.cols + c; }
    inside(r, c) { return r >= 0 && c >= 0 && r < this.rows && c < this.cols; }
    at(r, c) { return this.inside(r, c) ? this.cells[r * this.cols + c] : -1; }

    /** dir бағытындағы i-ші ұяшықтың координаты. */
    static step(r, c, dir, i) {
      return dir === ACROSS ? [r, c + i] : [r + i, c];
    }

    /**
     * Сөзді (r, c) ұяшығынан dir бағытымен орналастыруға бола ма.
     * Қайтарады: қиылыстар саны (≥0) немесе -1 (ереже бұзылады).
     */
    check(codes, r, c, dir) {
      const L = codes.length;
      const dr = dir === DOWN ? 1 : 0;
      const dc = dir === ACROSS ? 1 : 0;
      const endR = r + dr * (L - 1);
      const endC = c + dc * (L - 1);
      if (!this.inside(r, c) || !this.inside(endR, endC)) return -1;
      if (this.at(r - dr, c - dc) >= 0) return -1;
      if (this.at(endR + dr, endC + dc) >= 0) return -1;
      let cross = 0;
      for (let i = 0; i < L; i++) {
        const rr = r + dr * i;
        const cc = c + dc * i;
        const k = rr * this.cols + cc;
        const cur = this.cells[k];
        if (cur >= 0) {
          if (cur !== codes[i] || this.own[dir][k] >= 0) return -1;
          cross++;
        } else if (this.at(rr - dc, cc - dr) >= 0 || this.at(rr + dc, cc + dr) >= 0) {
          return -1;
        }
      }
      return cross;
    }

    /** Сөзді орналастыру (тексерусіз — алдын ала check() немесе spans() қолданылады). */
    place(id, codes, r, c, dir) {
      const index = this.placed.length;
      const dr = dir === DOWN ? 1 : 0;
      const dc = dir === ACROSS ? 1 : 0;
      for (let i = 0; i < codes.length; i++) {
        const k = (r + dr * i) * this.cols + (c + dc * i);
        if (this.cells[k] < 0) {
          this.cells[k] = codes[i];
          this.filled++;
        } else {
          this.crossings++;
        }
        this.own[dir][k] = index;
      }
      this.placed.push({ id, codes, r, c, dir });
      return index;
    }

    /** Соңғы орналастырылған сөзді алып тастау (артқа қайту үшін). */
    pop() {
      const w = this.placed.pop();
      if (!w) return null;
      const dr = w.dir === DOWN ? 1 : 0;
      const dc = w.dir === ACROSS ? 1 : 0;
      const other = 1 - w.dir;
      for (let i = 0; i < w.codes.length; i++) {
        const k = (w.r + dr * i) * this.cols + (w.c + dc * i);
        this.own[w.dir][k] = -1;
        if (this.own[other][k] < 0) {
          this.cells[k] = -1;
          this.filled--;
        } else {
          this.crossings--;
        }
      }
      return w;
    }

    /**
     * Зәкірлер: қиылыс жасауға болатын толтырылған ұяшықтар. Ұяшықтың тек бір бағытта
     * иесі бар — екінші (перпендикуляр) бағытта жаңа сөз өте алады.
     * Қайтарады: [{k, r, c, dir}] — dir — жаңа сөздің бағыты.
     */
    anchors() {
      const out = [];
      for (let k = 0; k < this.n; k++) {
        if (this.cells[k] < 0) continue;
        const a = this.own[ACROSS][k] >= 0;
        const d = this.own[DOWN][k] >= 0;
        if (a && !d) out.push({ k, r: (k / this.cols) | 0, c: k % this.cols, dir: DOWN });
        else if (d && !a) out.push({ k, r: (k / this.cols) | 0, c: k % this.cols, dir: ACROSS });
      }
      return out;
    }

    /** Бос ұяшыққа dir бағытында әріп қоюға бола ма (перпендикуляр көршілері бос па). */
    _freeOk(r, c, dir) {
      return dir === ACROSS
        ? this.at(r - 1, c) < 0 && this.at(r + 1, c) < 0
        : this.at(r, c - 1) < 0 && this.at(r, c + 1) < 0;
    }

    /**
     * Зәкір арқылы dir бағытында өтетін, ережеге сай барлық аралықтар (слоттар).
     * Әр слот үшін cb({r, c, len, pattern, crossings}) шақырылады. pattern — маска:
     * қиылыс ұяшықтарында әріп коды, қалғанында -1.
     */
    spans(anchor, dir, minLen, maxLen, cb) {
      const lineLen = dir === ACROSS ? this.cols : this.rows;
      const fixedR = anchor.r;
      const fixedC = anchor.c;
      const p = dir === ACROSS ? fixedC : fixedR;
      const cellAt = (pos) => (dir === ACROSS ? fixedR * this.cols + pos : pos * this.cols + fixedC);
      const usable = (pos) => {
        const k = cellAt(pos);
        if (this.cells[k] >= 0) return this.own[dir][k] < 0;
        return dir === ACROSS ? this._freeOk(fixedR, pos, dir) : this._freeOk(pos, fixedC, dir);
      };
      let lo = p;
      while (lo - 1 >= 0 && usable(lo - 1)) lo--;
      let hi = p;
      while (hi + 1 < lineLen && usable(hi + 1)) hi++;
      for (let s = lo; s <= p; s++) {
        if (s - 1 >= 0 && this.cells[cellAt(s - 1)] >= 0) continue;
        const eMin = Math.max(p, s + minLen - 1);
        const eMax = Math.min(hi, s + maxLen - 1);
        for (let e = eMin; e <= eMax; e++) {
          if (e + 1 < lineLen && this.cells[cellAt(e + 1)] >= 0) continue;
          const len = e - s + 1;
          const pattern = new Int8Array(len);
          let crossings = 0;
          for (let i = 0; i < len; i++) {
            const v = this.cells[cellAt(s + i)];
            pattern[i] = v;
            if (v >= 0) crossings++;
          }
          if (crossings === len) continue;
          cb(dir === ACROSS
            ? { r: fixedR, c: s, len, pattern, crossings, dir }
            : { r: s, c: fixedC, len, pattern, crossings, dir });
        }
      }
    }

    density() { return this.filled / this.n; }

    /** Толтырылған ұяшықтарды қамтитын ең кіші тікбұрыш. */
    bbox() {
      let r0 = this.rows, c0 = this.cols, r1 = -1, c1 = -1;
      for (let k = 0; k < this.n; k++) {
        if (this.cells[k] < 0) continue;
        const r = (k / this.cols) | 0;
        const c = k % this.cols;
        if (r < r0) r0 = r;
        if (r > r1) r1 = r;
        if (c < c0) c0 = c;
        if (c > c1) c1 = c;
      }
      if (r1 < 0) return { r0: 0, c0: 0, r1: -1, c1: -1, h: 0, w: 0 };
      return { r0, c0, r1, c1, h: r1 - r0 + 1, w: c1 - c0 + 1 };
    }

    /** Жай көшірме: орналастырылған сөздер тізімі (нәтижені сақтау үшін). */
    snapshot() {
      return this.placed.map((p) => ({ id: p.id, r: p.r, c: p.c, dir: p.dir, codes: p.codes }));
    }

    /** Көшірмеден торды қайта құру; dr, dc — ығысу (ортаға келтіру үшін). */
    static fromSnapshot(rows, cols, snap, dr, dc) {
      const g = new Grid(rows, cols);
      for (const p of snap) g.place(p.id, p.codes, p.r + (dr || 0), p.c + (dc || 0), p.dir);
      return g;
    }

    /**
     * Нөмірлеу: торды жол бойымен қарап, көлденең не тік сөз басталатын ұяшыққа
     * кезекті нөмір береді. Қайтарады: placed индексі → нөмір.
     */
    numbering() {
      const startAt = new Map();
      this.placed.forEach((p, i) => {
        const k = this.idx(p.r, p.c);
        if (!startAt.has(k)) startAt.set(k, []);
        startAt.get(k).push(i);
      });
      const numOf = new Array(this.placed.length);
      let num = 0;
      for (let k = 0; k < this.n; k++) {
        const list = startAt.get(k);
        if (!list) continue;
        num++;
        for (const i of list) numOf[i] = num;
      }
      return numOf;
    }
  }

  return { Grid, ACROSS, DOWN };
});
