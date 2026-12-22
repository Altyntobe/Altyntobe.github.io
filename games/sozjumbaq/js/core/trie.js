/**
 * trie.js — префикс ағашы (trie).
 *
 * Әр түйін бір әріпке сәйкес келеді, түбірден жапыраққа дейінгі жол — сөз.
 * Техникалық тапсырмада ұсынылған құрылым: сөзді іздеу O(L), префикс бойынша іздеу
 * және «?» белгісі бар маска бойынша іздеу (мысалы «қ?р?қ») қолдау көрсетеді.
 *
 * Маска бойынша іздеуде белгісіз «?» позициясында түйіннің барлық баласы қаралады,
 * сондықтан белгілі әріптер маска басында болса, іздеу жылдам; соңында болса — баяулайды.
 * Бұл қасиет зерттеу бөлімінде позициялық битсет индексімен салыстырылады.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.SJ = root.SJ || {}).Trie = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function makeNode() {
    return { kids: new Map(), ids: null };
  }

  class Trie {
    constructor() {
      this.root = makeNode();
      this.size = 0;
      this.nodeCount = 1;
    }

    /** Сөзді (әріп кодтарының массиві) қосу; id — сөздің сөздіктегі нөмірі. */
    insert(codes, id) {
      let node = this.root;
      for (let i = 0; i < codes.length; i++) {
        let next = node.kids.get(codes[i]);
        if (!next) {
          next = makeNode();
          node.kids.set(codes[i], next);
          this.nodeCount++;
        }
        node = next;
      }
      if (!node.ids) node.ids = [];
      node.ids.push(id);
      this.size++;
    }

    /** Сөз ағашта бар ма. */
    has(codes) {
      let node = this.root;
      for (let i = 0; i < codes.length && node; i++) node = node.kids.get(codes[i]);
      return !!(node && node.ids);
    }

    /** Берілген префикспен басталатын барлық сөздердің id-лері. */
    withPrefix(codes) {
      let node = this.root;
      for (let i = 0; i < codes.length && node; i++) node = node.kids.get(codes[i]);
      const out = [];
      if (!node) return out;
      const stack = [node];
      while (stack.length) {
        const n = stack.pop();
        if (n.ids) for (const id of n.ids) out.push(id);
        for (const k of n.kids.values()) stack.push(k);
      }
      return out;
    }

    /**
     * Маска бойынша іздеу. pattern — ұзындығы L болатын массив: әріп коды немесе -1 («?»).
     * Тек ұзындығы дәл L болатын сөздер қайтарылады.
     */
    match(pattern, out) {
      const res = out || [];
      const L = pattern.length;
      const walk = (node, depth) => {
        if (depth === L) {
          if (node.ids) for (const id of node.ids) res.push(id);
          return;
        }
        const want = pattern[depth];
        if (want >= 0) {
          const next = node.kids.get(want);
          if (next) walk(next, depth + 1);
        } else {
          for (const next of node.kids.values()) walk(next, depth + 1);
        }
      };
      walk(this.root, 0);
      return res;
    }

    count(pattern) {
      return this.match(pattern).length;
    }
  }

  return { Trie };
});
