/**
 * screens.js — басты бет, статистика, сөздік экрандары.
 */
(function (root) {
  'use strict';
  const SJ = (root.SJ = root.SJ || {});
  const { $, el, fmtTime, DIFF_NAMES } = SJ.Fx;
  const Store = SJ.Store;

  /** Сандарды қазақша пішімдеу: мыңдықтар бос орынмен бөлінеді (1 494). */
  const nf = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
  const pct = (x) => `${Math.round(x * 100)} %`;

  // ===================== Басты бет =====================
  function themeOptions(select, withCounts) {
    const lex = SJ.app.lexicon;
    const counts = lex.themeCounts();
    const items = Object.entries(lex.themes).sort((a, b) => a[1].localeCompare(b[1], 'kk'));
    for (const [code, name] of items) {
      select.appendChild(el('option', { value: code, text: withCounts ? `${name} (${counts[code] || 0})` : name }));
    }
  }

  function initHome() {
    const form = $('#setupForm');
    themeOptions($('#themeSelect'), true);
    const s = Store.settings();
    form.querySelector(`input[name="size"][value="${s.size}"]`).checked = true;
    form.querySelector(`input[name="difficulty"][value="${s.difficulty}"]`).checked = true;
    $('#themeSelect').value = s.topic && SJ.app.lexicon.themes[s.topic] ? s.topic : '';
    $('#themeOnly').checked = s.themeOnly;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const params = {
        size: Number(fd.get('size')),
        difficulty: String(fd.get('difficulty')),
        theme: String(fd.get('theme') || '') || null,
        themeOnly: $('#themeOnly').checked,
      };
      Store.saveSettings({ size: params.size, difficulty: params.difficulty, topic: params.theme || '', themeOnly: params.themeOnly });
      SJ.app.newGame(params);
    });
    $('#dailyBtn').addEventListener('click', () => SJ.app.dailyGame());
    $('#resumeBtn').addEventListener('click', () => SJ.app.resumeGame());
    $('#reviewBtn').addEventListener('click', () => SJ.app.reviewGame());
    $('#joinForm').addEventListener('submit', (e) => {
      e.preventDefault();
      SJ.app.openCode($('#joinCode').value);
    });

    const lex = SJ.app.lexicon;
    const meta = lex.meta || {};
    const verified = lex.entries.filter((e) => e.v).length;
    $('#lexMeta').textContent = `Сөздікте ${nf(lex.size)} сөз · ${Object.keys(lex.themes).length} тақырып · ` +
      `${pct(verified / Math.max(1, lex.size))} негізгі сөздіктерде расталған` + (meta.version ? '' : '');
    heroDemo();
  }

  /** Басты беттегі шағын безендіру торы (әр ашылғанда жаңа). */
  function heroDemo() {
    const box = $('#heroDemo');
    const p = SJ.Generator.generate(SJ.app.lexicon, { rows: 9, cols: 9, difficulty: 'easy', seed: Date.now() % 100000, timeLimitMs: 300, targetDensity: 0.5 });
    if (!p) return;
    box.textContent = '';
    const g = el('div', { class: 'lab-board hero-board' });
    g.style.setProperty('--n', 9);
    const starts = new Map();
    p.words.forEach((w) => starts.set(w.r * 9 + w.c, w.num));
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const ch = [...p.grid[r]][c];
        if (ch === '#') { g.appendChild(el('div', { class: 'cell void' })); continue; }
        const k = r * 9 + c;
        g.appendChild(el('div', { class: 'cell open' }, [starts.has(k) ? el('span', { class: 'num', text: starts.get(k) }) : null, el('span', { class: 'ch', text: SJ.Alphabet.upper(ch) })]));
      }
    }
    box.appendChild(g);
  }

  function refreshHome() {
    const saved = Store.loadGame();
    const card = $('#resumeCard');
    if (saved && saved.state && !saved.state.completed) {
      const p = saved.puzzle;
      const t = saved.state.elapsedMs || 0;
      $('#resumeInfo').textContent = `${p.rows}×${p.cols} · ${DIFF_NAMES[p.difficulty] || ''} · ${p.words.length} сөз · ${fmtTime(t)}`;
      card.classList.remove('hidden');
    } else {
      card.classList.add('hidden');
    }
    const d = SJ.app.dailyParams();
    const themeName = d.theme ? SJ.app.lexicon.themes[d.theme] : 'аралас';
    $('#dailyInfo').textContent = `${d.date}: ${DIFF_NAMES[d.difficulty]} деңгей, тақырыбы — «${themeName}». Тапсырма барлық ойыншыға бірдей.`;
    const st = Store.stats();
    const done = st.daily[d.date];
    const box = $('#dailyStats');
    box.textContent = '';
    box.appendChild(el('span', { class: 'pill', text: `${d.size}×${d.size}` }));
    if (done) box.appendChild(el('span', { class: 'pill', text: `Шешілді: ${fmtTime(done.timeMs)}` }));
    const streak = SJ.Achievements.streak(st.daily, d.date);
    if (streak) box.appendChild(el('span', { class: 'pill accent', text: `🔥 ${streak} күн қатарынан` }));
    refreshReview();
    $('#joinInfo').textContent = SJ.app.server
      ? 'Мұғалім берген 6 таңбалы сынып кодын, досыңыз жіберген сөзжұмбақ кодын не сілтемесін қойыңыз.'
      : 'Досыңыз жіберген сөзжұмбақ кодын не сілтемесін қойыңыз. Сынып коды бағдарлама мұғалімнің серверінде ашылғанда жұмыс істейді.';
  }

  /** «Қайталау» картасы: бейімделу моделінің жиынтығы. */
  function refreshReview() {
    const prog = Store.progress();
    const sum = SJ.Learner.summary(prog);
    const box = $('#reviewStats');
    box.textContent = '';
    if (!sum.seen) {
      $('#reviewInfo').textContent = 'Сөзжұмбақ шешкен сайын бағдарлама қай сөзде қиналғаныңызды есте сақтап, оларды кейін қайталатады.';
      $('#reviewBtn').disabled = true;
      return;
    }
    $('#reviewBtn').disabled = false;
    $('#reviewInfo').textContent = sum.due
      ? `Бүгін ${sum.due} сөзді қайталау керек: олардан шағын сөзжұмбақ құрастырылады.`
      : 'Бүгінге қайталайтын сөз қалмады. Қайталау сөзжұмбағы үйреніп жүрген сөздеріңізден құрылады.';
    box.appendChild(el('span', { class: 'pill' + (sum.due ? ' accent' : ''), text: `Қайталау: ${sum.due}` }));
    box.appendChild(el('span', { class: 'pill', text: `Үйреніп жүр: ${sum.learning}` }));
    box.appendChild(el('span', { class: 'pill', text: `Меңгерілді: ${sum.mastered}` }));
  }

  function renderVocab() {
    const prog = Store.progress();
    const sum = SJ.Learner.summary(prog);
    const k = $('#vocabKpis');
    k.textContent = '';
    [
      ['Кездескен сөз', nf(sum.seen)],
      ['Меңгерілді', nf(sum.mastered)],
      ['Үйреніп жүр', nf(sum.learning)],
      ['Қайталау керек', nf(sum.due)],
      ['Көмексіз табу', sum.total ? pct(sum.accuracy) : '—'],
    ].forEach(([kk, v]) => k.appendChild(el('div', { class: 'kpi' }, [el('div', { class: 'v', text: v }), el('div', { class: 'k', text: kk })])));
    const bar = $('#vocabBar');
    bar.textContent = '';
    if (sum.seen) {
      for (const [cls, n] of [['mastered', sum.mastered], ['learning', sum.learning], ['due', sum.due]]) {
        if (n) { const seg = el('span', { class: `seg-${cls}` }); seg.style.flexGrow = String(n); bar.appendChild(seg); }
      }
    }
    const due = SJ.Learner.dueWords(prog);
    $('#vocabDue').textContent = due.length
      ? `Бүгін қайталайтын сөздер: ${due.slice(0, 15).join(', ')}${due.length > 15 ? '…' : ''}`
      : sum.seen ? 'Бүгін қайталайтын сөз жоқ.' : 'Әзірге дерек жоқ: бірінші сөзжұмбақты шешіңіз.';
    $('#vocabReview').disabled = !sum.seen;
    $('#achCount').textContent = `${SJ.Achievements.render($('#badges'))} / ${SJ.Achievements.LIST.length}`;
  }

  // ===================== Статистика =====================
  let lbFilter = { size: 15, difficulty: 'medium' };

  function renderStats() {
    renderVocab();
    const st = Store.stats();
    const kpis = $('#kpis');
    kpis.textContent = '';
    const avg = st.completed ? st.totalMs / st.completed : 0;
    [
      ['Басталған ойын', nf(st.played)],
      ['Шешілген', nf(st.completed)],
      ['Орташа уақыт', st.completed ? fmtTime(avg) : '—'],
      ['Табылған сөз', nf(st.words)],
      ['Көмек саны', nf(st.hints)],
    ].forEach(([k, v]) => kpis.appendChild(el('div', { class: 'kpi' }, [el('div', { class: 'v', text: v }), el('div', { class: 'k', text: k })])));

    const best = $('#bestTable');
    best.textContent = '';
    best.appendChild(el('tr', {}, [el('th', { text: 'Тор' }), ...['easy', 'medium', 'hard'].map((d) => el('th', { class: 'num', text: DIFF_NAMES[d] }))]));
    for (const size of [10, 13, 15, 21]) {
      best.appendChild(el('tr', {}, [el('td', { text: `${size}×${size}` }), ...['easy', 'medium', 'hard'].map((d) => {
        const b = st.best[`${size}-${d}`];
        return el('td', { class: 'num', text: b ? `${fmtTime(b.timeMs)}${b.hints ? ` (${b.hints} көмек)` : ''}` : '—' });
      })]));
    }

    const hist = $('#historyTable');
    hist.textContent = '';
    hist.appendChild(el('tr', {}, ['Күні', 'Тор', 'Деңгей', 'Тақырып', 'Уақыт', 'Ұпай', 'Көмек'].map((h, i) => el('th', { class: i >= 4 ? 'num' : '', text: h }))));
    if (!st.history.length) hist.appendChild(el('tr', {}, [el('td', { colspan: '7', class: 'muted', text: 'Әзірге ойын жоқ' })]));
    for (const h of st.history) {
      hist.appendChild(el('tr', {}, [
        el('td', { text: h.daily ? `${h.date} ★` : h.date }),
        el('td', { text: `${h.size}×${h.cols || h.size}` }),
        el('td', { text: h.custom ? '—' : DIFF_NAMES[h.difficulty] || h.difficulty }),
        el('td', { text: h.custom ? h.custom : h.theme ? SJ.app.lexicon.themes[h.theme] || h.theme : '—' }),
        el('td', { class: 'num', text: fmtTime(h.timeMs) }),
        el('td', { class: 'num', text: nf(h.score) }),
        el('td', { class: 'num', text: nf(h.hints) }),
      ]));
    }
    renderLeaderboard();
  }

  function renderLbFilter() {
    const box = $('#lbFilter');
    box.textContent = '';
    for (const size of [10, 13, 15, 21]) {
      for (const d of ['easy', 'medium', 'hard']) {
        const b = el('button', { type: 'button', 'aria-pressed': lbFilter.size === size && lbFilter.difficulty === d ? 'true' : 'false', text: `${size} · ${DIFF_NAMES[d]}` });
        b.addEventListener('click', () => { lbFilter = { size, difficulty: d }; renderLbFilter(); renderLeaderboard(); });
        box.appendChild(b);
      }
    }
  }

  async function renderLeaderboard() {
    const t = $('#lbTable');
    t.textContent = '';
    const res = await SJ.Fx.api(`/api/leaderboard?size=${lbFilter.size}&difficulty=${lbFilter.difficulty}`);
    if (!res || res.error) {
      $('#lbNote').textContent = '— сервер іске қосылғанда қолжетімді (npm start)';
      return;
    }
    $('#lbNote').textContent = '';
    t.appendChild(el('tr', {}, ['#', 'Есімі', 'Уақыт', 'Ұпай', 'Көмек', 'Күні'].map((h, i) => el('th', { class: i >= 2 && i <= 4 ? 'num' : '', text: h }))));
    if (!res.rows.length) t.appendChild(el('tr', {}, [el('td', { colspan: '6', class: 'muted', text: 'Әзірге нәтиже жоқ' })]));
    res.rows.forEach((r, i) => t.appendChild(el('tr', { class: i === 0 ? 'best' : '' }, [
      el('td', { text: i + 1 }), el('td', { text: r.name }), el('td', { class: 'num', text: fmtTime(r.timeMs) }),
      el('td', { class: 'num', text: nf(r.score) }), el('td', { class: 'num', text: nf(r.hints) }), el('td', { text: r.date }),
    ])));
  }

  function initStats() {
    renderLbFilter();
    $('#vocabReview').addEventListener('click', () => SJ.app.reviewGame());
    $('#resetStats').addEventListener('click', () => {
      SJ.Fx.modal('Статистиканы тазалау', 'Барлық жергілікті статистика өшіріледі.', [
        { label: 'Бас тарту' },
        { label: 'Тазалау', primary: true, onClick: () => { Store.resetStats(); renderStats(); } },
      ]);
    });
  }

  // ===================== Сөздік =====================
  const PAGE = 40;
  let dictPage = 0;
  let dictIndex = null;

  function initDict() {
    themeOptions($('#dictTheme'), false);
    const lex = SJ.app.lexicon;
    const k = $('#dictKpis');
    const verified = lex.entries.filter((e) => e.v).length;
    const avgLen = lex.words.reduce((s, w) => s + w.codes.length, 0) / Math.max(1, lex.size);
    const kaz = lex.entries.filter((e) => /[әғқңөұүһі]/.test(e.w)).length;
    [
      ['Сұрағы бар сөз', nf(lex.size)],
      ['Негізгі сөздікте расталған', pct(verified / Math.max(1, lex.size))],
      ['Тақырып', nf(Object.keys(lex.themes).length)],
      ['Орташа ұзындық', avgLen.toFixed(1)],
      ['Қазақ әрпі бар сөз', pct(kaz / Math.max(1, lex.size))],
    ].forEach(([kk, v]) => k.appendChild(el('div', { class: 'kpi' }, [el('div', { class: 'v', text: v }), el('div', { class: 'k', text: kk })])));
    for (const id of ['#dictSearch', '#dictTheme', '#dictLevel', '#dictFlagged']) {
      $(id).addEventListener('input', () => { dictPage = 0; renderDict(); });
    }
    $('#dictCopyFlags').addEventListener('click', copyFlags);
  }

  /** Белгіленген анықтамаларды «сөз|анықтама|тақырып» жолдары ретінде көшіру. */
  function copyFlags() {
    const flags = SJ.Store.flags();
    const words = Object.keys(flags).sort((a, b) => a.localeCompare(b, 'kk'));
    if (!words.length) { SJ.Fx.toast('Белгіленген анықтама жоқ'); return; }
    const lex = SJ.app.lexicon;
    const text = words.map((w) => {
      const id = lex.idOf(w);
      const e = id >= 0 ? lex.entry(id) : null;
      return `${w}|${e ? e.c : flags[w].clue || ''}|${e ? e.t : flags[w].theme || ''}`;
    }).join('\n');
    const fallback = () => {
      const ta = el('textarea', { class: 'copy-area', rows: '8', readonly: 'readonly' });
      ta.value = text;
      SJ.Fx.modal('Белгіленген анықтамалар', el('div', {}, [el('p', { class: 'muted small', text: 'Мәтінді белгілеп, көшіріңіз.' }), ta]), [{ label: 'Жабу', primary: true }]);
      ta.focus();
      ta.select();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => SJ.Fx.toast(`Көшірілді: ${words.length} жол`), fallback);
    } else fallback();
  }

  function dictRows() {
    const lex = SJ.app.lexicon;
    const q = SJ.Alphabet.normalize($('#dictSearch').value || '').replace(/[*_.]/g, '?');
    const theme = $('#dictTheme').value;
    const level = $('#dictLevel').value;
    let ids;
    if (q.includes('?') && /^[\p{L}?]+$/u.test(q)) {
      // Маска бойынша іздеу — генератор қолданатын позициялық битсет индексі
      if (!dictIndex) dictIndex = SJ.PatternIndex.create('bitset', lex.words);
      const chars = [...q];
      const valid = chars.every((ch) => ch === '?' || SJ.Alphabet.code(ch) >= 0);
      const pattern = Int8Array.from(chars.map((ch) => (ch === '?' ? -1 : SJ.Alphabet.code(ch))));
      ids = valid ? dictIndex.query(pattern) : [];
    } else {
      ids = [];
      for (let i = 0; i < lex.size; i++) {
        const e = lex.entry(i);
        if (!q || e.w.includes(q) || e.c.toLocaleLowerCase('kk-KZ').includes(q)) ids.push(i);
      }
    }
    const onlyFlagged = $('#dictFlagged').checked;
    const flags = onlyFlagged ? SJ.Store.flags() : null;
    return ids.filter((i) => {
      const e = lex.entry(i);
      if (flags && !flags[e.w]) return false;
      if (theme && !lex.inTheme(i, theme)) return false;
      if (level && String(e.l) !== level) return false;
      return true;
    }).sort((a, b) => lex.entry(a).w.localeCompare(lex.entry(b).w, 'kk'));
  }

  function renderDict() {
    const lex = SJ.app.lexicon;
    const ids = dictRows();
    const pages = Math.max(1, Math.ceil(ids.length / PAGE));
    if (dictPage >= pages) dictPage = pages - 1;
    $('#dictCount').textContent = `Табылды: ${nf(ids.length)} сөз`;
    const flags = SJ.Store.flags();
    const nFlags = Object.keys(flags).length;
    $('#dictFlaggedLabel').textContent = `Ойында белгіленген анықтамалар (${nFlags})`;
    const t = $('#dictTable');
    t.textContent = '';
    t.appendChild(el('tr', {}, ['Сөз', 'Анықтама', 'Тақырып', 'Деңгей', 'Қиындық', 'Дереккөз'].map((h, i) => el('th', { class: i === 3 || i === 4 ? 'num' : '', text: h }))));
    const SRC = { 1: 'slv_lemm', 2: 'Apertium', 3: 'екеуі де', 0: 'тексерілмеген' };
    for (const i of ids.slice(dictPage * PAGE, dictPage * PAGE + PAGE)) {
      const e = lex.entry(i);
      t.appendChild(el('tr', {}, [
        el('td', {}, [el('b', { text: e.w }), flags[e.w] ? el('span', { class: 'flag-mark', title: 'Ойында белгіленген', text: ' ⚑' }) : null]),
        el('td', { text: e.c }),
        el('td', { text: lex.themes[e.t] || e.t }),
        el('td', { class: 'num', text: e.l }),
        el('td', { class: 'num', text: (e.d || 0).toFixed(2) }),
        el('td', {}, [el('span', { class: 'tag' + (e.v ? ' ok' : ' warn'), text: SRC[e.s || 0] })]),
      ]));
    }
    const pager = $('#dictPager');
    pager.textContent = '';
    if (pages > 1) {
      const add = (label, p, disabled) => {
        const b = el('button', { type: 'button', class: 'btn sm' + (p === dictPage ? ' primary' : ''), text: label, disabled: disabled || null });
        b.addEventListener('click', () => { dictPage = p; renderDict(); });
        pager.appendChild(b);
      };
      add('‹', Math.max(0, dictPage - 1), dictPage === 0);
      const from = Math.max(0, dictPage - 3);
      const to = Math.min(pages - 1, from + 6);
      for (let p = from; p <= to; p++) add(String(p + 1), p);
      add('›', Math.min(pages - 1, dictPage + 1), dictPage === pages - 1);
    }
  }

  SJ.Screens = { initHome, refreshHome, initStats, renderStats, initDict, renderDict };
})(typeof self !== 'undefined' ? self : this);
