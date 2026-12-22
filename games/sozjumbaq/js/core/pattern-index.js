/**
 * pattern-index.js — маска бойынша сөз іздеуге арналған индекстер.
 *
 * Негізгі құрылым — позициялық битсет индексі (BitsetIndex):
 *   әр ұзындық L үшін, әр позиция p (0..L-1) және әр әріп c (0..41) үшін
 *   «L ұзындықты, p-орнында c әрпі тұрған сөздер» жиыны биттер массиві ретінде сақталады.
 *   «қ?р?қ» маскасына сәйкес сөздер = B[5][0][қ] ∧ B[5][2][р] ∧ B[5][4][қ].
 *   32 сөз бір машиналық сөзде тексеріледі, сондықтан іздеу белгілі әріптердің
 *   орнына тәуелсіз әрі өте жылдам.
 *
 * Салыстыру үшін тағы екі индекс бар (бірдей интерфейс):
 *   TrieIndex — префикс ағашы бойынша іздеу (trie.js);
 *   ScanIndex — ұзындығы сәйкес сөздерді түгел қарап шығу (қарапайым әдіс, baseline).
 *
 * Барлық индекстің интерфейсі: query(pattern) → id массиві, count(pattern) → сан.
 * pattern — Int8Array/массив: әріп коды немесе -1 (белгісіз әріп).
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./trie.js'), require('./alphabet.js'));
  else (root.SJ = root.SJ || {}).PatternIndex = factory(root.SJ.Trie, root.SJ.Alphabet);
})(typeof self !== 'undefined' ? self : this, function (TrieMod, Alphabet) {
  'use strict';

  const A = Alphabet.SIZE;

  function popcount32(x) {
    x -= (x >>> 1) & 0x55555555;
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  /**
   * words — {codes: Uint8Array} объектілерінің массиві; ids — индекске кіретін сөздердің
   * нөмірлері (берілмесе — барлығы).
   */
  class BitsetIndex {
    constructor(words, ids) {
      this.kind = 'bitset';
      this.byLen = new Map();
      const list = ids || words.map((_, i) => i);
      const groups = new Map();
      for (const id of list) {
        const L = words[id].codes.length;
        if (!groups.has(L)) groups.set(L, []);
        groups.get(L).push(id);
      }
      for (const [L, gids] of groups) {
        const n = gids.length;
        const W = (n + 31) >>> 5;
        const bits = new Array(L);
        for (let p = 0; p < L; p++) bits[p] = new Array(A).fill(null);
        for (let local = 0; local < n; local++) {
          const codes = words[gids[local]].codes;
          const word = local >>> 5;
          const mask = 1 << (local & 31);
          for (let p = 0; p < L; p++) {
            let arr = bits[p][codes[p]];
            if (!arr) arr = bits[p][codes[p]] = new Uint32Array(W);
            arr[word] |= mask;
          }
        }
        this.byLen.set(L, { ids: Int32Array.from(gids), bits, W, n });
      }
      this.size = list.length;
    }

    /** Маскадағы белгілі әріптер үшін биттер массивтерін жинау (жоқ болса — null). */
    _lists(pattern) {
      const g = this.byLen.get(pattern.length);
      if (!g) return null;
      const lists = [];
      for (let p = 0; p < pattern.length; p++) {
        const c = pattern[p];
        if (c < 0) continue;
        const arr = g.bits[p][c];
        if (!arr) return null;
        lists.push(arr);
      }
      return { g, lists };
    }

    query(pattern, out) {
      const res = out || [];
      const q = this._lists(pattern);
      if (!q) return res;
      const { g, lists } = q;
      const W = g.W;
      for (let w = 0; w < W; w++) {
        let x = w === W - 1 && (g.n & 31) ? (0xffffffff >>> (32 - (g.n & 31))) : 0xffffffff;
        for (let k = 0; k < lists.length && x; k++) x &= lists[k][w];
        while (x) {
          const t = x & -x;
          const bit = 31 - Math.clz32(t);
          res.push(g.ids[(w << 5) + bit]);
          x ^= t;
        }
      }
      return res;
    }

    count(pattern) {
      const q = this._lists(pattern);
      if (!q) return 0;
      const { g, lists } = q;
      const W = g.W;
      let total = 0;
      for (let w = 0; w < W; w++) {
        let x = w === W - 1 && (g.n & 31) ? (0xffffffff >>> (32 - (g.n & 31))) : 0xffffffff;
        for (let k = 0; k < lists.length && x; k++) x &= lists[k][w];
        if (x) total += popcount32(x);
      }
      return total;
    }

    /** Индекстің жадтағы көлемі (байт) — зерттеу кестелері үшін. */
    memoryBytes() {
      let bytes = 0;
      for (const g of this.byLen.values()) {
        bytes += g.ids.byteLength;
        for (const row of g.bits) for (const arr of row) if (arr) bytes += arr.byteLength;
      }
      return bytes;
    }
  }

  class TrieIndex {
    constructor(words, ids) {
      this.kind = 'trie';
      this.trie = new TrieMod.Trie();
      const list = ids || words.map((_, i) => i);
      for (const id of list) this.trie.insert(words[id].codes, id);
      this.size = list.length;
    }
    query(pattern, out) { return this.trie.match(pattern, out); }
    count(pattern) { return this.trie.match(pattern).length; }
    memoryBytes() { return this.trie.nodeCount * 64; } // шамамен: Map + объект
  }

  class ScanIndex {
    constructor(words, ids) {
      this.kind = 'scan';
      this.words = words;
      this.byLen = new Map();
      const list = ids || words.map((_, i) => i);
      for (const id of list) {
        const L = words[id].codes.length;
        if (!this.byLen.has(L)) this.byLen.set(L, []);
        this.byLen.get(L).push(id);
      }
      this.size = list.length;
    }
    query(pattern, out) {
      const res = out || [];
      const ids = this.byLen.get(pattern.length);
      if (!ids) return res;
      outer: for (const id of ids) {
        const codes = this.words[id].codes;
        for (let p = 0; p < pattern.length; p++) {
          if (pattern[p] >= 0 && codes[p] !== pattern[p]) continue outer;
        }
        res.push(id);
      }
      return res;
    }
    count(pattern) { return this.query(pattern).length; }
    memoryBytes() { let n = 0; for (const a of this.byLen.values()) n += a.length * 4; return n; }
  }

  function create(kind, words, ids) {
    if (kind === 'trie') return new TrieIndex(words, ids);
    if (kind === 'scan') return new ScanIndex(words, ids);
    return new BitsetIndex(words, ids);
  }

  return { BitsetIndex, TrieIndex, ScanIndex, create, popcount32 };
});
