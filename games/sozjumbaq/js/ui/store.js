/**
 * store.js — браузердің localStorage қоймасы: баптаулар, ағымдағы ойын, статистика.
 *
 * localStorage кейде қолжетімсіз (жеке режим) немесе ескі/бүлінген дерек сақтауы мүмкін,
 * сондықтан әр оқу try/catch ішінде, ал құрылымы тексеріліп барып қолданылады.
 */
(function (root) {
  'use strict';
  const SJ = (root.SJ = root.SJ || {});
  const PREFIX = 'sozjumbaq.';
  const HISTORY_MAX = 40;
  const RECENT_MAX = 400;

  function read(key, fallback) {
    try {
      const raw = root.localStorage.getItem(PREFIX + key);
      if (raw === null) return fallback;
      const v = JSON.parse(raw);
      return v === null || v === undefined ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      root.localStorage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function remove(key) {
    try { root.localStorage.removeItem(PREFIX + key); } catch (e) { /* елемеу */ }
  }

  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

  function emptyStats() {
    return { played: 0, completed: 0, totalMs: 0, words: 0, hints: 0, best: {}, history: [], daily: {} };
  }

  const Store = {
    settings() {
      const s = read('settings', {});
      return {
        theme: s.theme === 'dark' ? 'dark' : s.theme === 'light' ? 'light' : null,
        size: [10, 13, 15, 21].includes(Number(s.size)) ? Number(s.size) : 15,
        difficulty: ['easy', 'medium', 'hard'].includes(s.difficulty) ? s.difficulty : 'medium',
        topic: typeof s.topic === 'string' ? s.topic : '',
        themeOnly: !!s.themeOnly,
        name: typeof s.name === 'string' ? s.name.slice(0, 20) : '',
        kbd: !!s.kbd,
      };
    },
    saveSettings(patch) {
      return write('settings', Object.assign(Store.settings(), patch));
    },

    /** Ойыншы «қате болуы мүмкін» деп белгілеген анықтамалар (сұрақтар банкін тексеруге). */
    flags() {
      const f = read('flags', {});
      return isObj(f) ? f : {};
    },
    toggleFlag(word, info) {
      const f = Store.flags();
      if (f[word]) delete f[word];
      else f[word] = Object.assign({ at: Date.now() }, info || {});
      write('flags', f);
      return !!f[word];
    },

    saveGame(record) { return write('current', record); },
    loadGame() {
      const g = read('current', null);
      if (!isObj(g) || !isObj(g.puzzle) || !Array.isArray(g.puzzle.grid) || !Array.isArray(g.puzzle.words)) return null;
      return g;
    },
    clearGame() { remove('current'); },

    stats() {
      const s = read('stats', null);
      if (!isObj(s)) return emptyStats();
      const base = emptyStats();
      for (const k of ['played', 'completed', 'totalMs', 'words', 'hints']) base[k] = Math.max(0, Number(s[k]) || 0);
      if (isObj(s.best)) base.best = s.best;
      if (Array.isArray(s.history)) base.history = s.history.filter(isObj).slice(0, HISTORY_MAX);
      if (isObj(s.daily)) base.daily = s.daily;
      return base;
    },
    recordStart() {
      const s = Store.stats();
      s.played++;
      return write('stats', s);
    },
    /** Аяқталған ойынды тіркеу; қайтарады — жаңа рекорд болса true. */
    recordFinish(info) {
      const s = Store.stats();
      s.completed++;
      s.totalMs += info.timeMs;
      s.words += info.words;
      s.hints += info.hints;
      const key = `${info.size}-${info.difficulty}`;
      const prev = s.best[key];
      // өз тізімінен құрылған тор стандартты өлшемдердің рекордына кірмейді
      const isBest = !info.custom && (!prev || (info.hints === 0 && (prev.hints > 0 || info.timeMs < prev.timeMs)));
      if (isBest && info.hints === 0) s.best[key] = { timeMs: info.timeMs, score: info.score, date: info.date, hints: 0 };
      else if (!prev && !info.custom) s.best[key] = { timeMs: info.timeMs, score: info.score, date: info.date, hints: info.hints };
      s.history.unshift(info);
      s.history = s.history.slice(0, HISTORY_MAX);
      if (info.daily) s.daily[info.daily] = { timeMs: info.timeMs, score: info.score };
      write('stats', s);
      return isBest && info.hints === 0;
    },
    resetStats() { remove('stats'); },

    // ---------- Бейімделу: әр сөздің прогресі (learner.js) ----------
    progress() {
      const p = read('progress', {});
      return isObj(p) ? p : {};
    },
    saveProgress(p) { return write('progress', p); },
    /** Ойын сөздігінде жоқ (мұғалім тізіміндегі) сөздердің анықтамалары — қайталау сөзжұмбағы үшін. */
    extraClues() {
      const c = read('extraClues', {});
      return isObj(c) ? c : {};
    },
    saveExtraClues(map) {
      const keys = Object.keys(map);
      // ең көбі 600 сөз сақталады
      const out = {};
      for (const k of keys.slice(-600)) if (typeof map[k] === 'string') out[k] = map[k].slice(0, 300);
      return write('extraClues', out);
    },

    // ---------- Мұғалім тізімдері ----------
    draft() {
      const d = read('draft', {});
      return { title: isObj(d) && typeof d.title === 'string' ? d.title : '', text: isObj(d) && typeof d.text === 'string' ? d.text : '' };
    },
    saveDraft(d) { return write('draft', { title: String(d.title || '').slice(0, 80), text: String(d.text || '').slice(0, 20000) }); },
    lists() {
      const l = read('lists', []);
      return Array.isArray(l) ? l.filter((x) => isObj(x) && typeof x.title === 'string' && typeof x.text === 'string') : [];
    },
    saveList(title, text) {
      const t = String(title || '').trim().slice(0, 80) || 'Атаусыз тізім';
      const list = Store.lists().filter((x) => x.title !== t);
      list.unshift({ title: t, text: String(text || '').slice(0, 20000), at: Date.now() });
      write('lists', list.slice(0, 30));
      return t;
    },
    deleteList(title) { write('lists', Store.lists().filter((x) => x.title !== title)); },

    // ---------- Сыныпқа таратылған сөзжұмбақтар (мұғалім кілтімен) ----------
    rooms() {
      const r = read('rooms', []);
      return Array.isArray(r) ? r.filter((x) => isObj(x) && /^[A-Z0-9]{6}$/.test(x.code) && typeof x.key === 'string') : [];
    },
    addRoom(room) {
      const list = Store.rooms().filter((x) => x.code !== room.code);
      list.unshift({ code: room.code, key: room.key, title: String(room.title || '').slice(0, 80), at: Date.now(), words: room.words || 0 });
      write('rooms', list.slice(0, 20));
    },
    deleteRoom(code) { write('rooms', Store.rooms().filter((x) => x.code !== code)); },

    // ---------- Жетістіктер және есептегіштер ----------
    achievements() {
      const a = read('ach', {});
      return isObj(a) ? a : {};
    },
    unlock(ids) {
      const a = Store.achievements();
      const fresh = ids.filter((id) => !a[id]);
      for (const id of fresh) a[id] = new Date().toISOString().slice(0, 10);
      if (fresh.length) write('ach', a);
      return fresh;
    },
    counters() {
      const c = read('counters', {});
      return { created: Math.max(0, Number(c.created) || 0), reviews: Math.max(0, Number(c.reviews) || 0), shared: Math.max(0, Number(c.shared) || 0), rooms: Math.max(0, Number(c.rooms) || 0) };
    },
    bump(key) {
      const c = Store.counters();
      c[key] = (c[key] || 0) + 1;
      write('counters', c);
      return c;
    },

    recentWords() {
      const r = read('recent', []);
      return new Set(Array.isArray(r) ? r.filter((w) => typeof w === 'string') : []);
    },
    pushRecent(words) {
      const r = read('recent', []);
      const list = (Array.isArray(r) ? r : []).concat(words).slice(-RECENT_MAX);
      write('recent', list);
    },
  };

  SJ.Store = Store;
})(typeof self !== 'undefined' ? self : this);
