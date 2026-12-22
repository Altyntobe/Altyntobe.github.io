/**
 * create.js — «Құрастыру» экраны: мұғалім (кез келген пайдаланушы) өз сөздерінен сөзжұмбақ жасайды.
 *
 * Мүмкіндіктері: мәтінді тірі талдау (қате жолдар, анықтамасы жоқ сөздер), сөздіктен тақырып
 * бойынша сөз қосу, ЖИ көмекшісі (сервер мен тілдік модель бапталса), тізімдерді сақтау,
 * құрастыру, алдын ала қарау, ойнау, басып шығару (жауаптарымен), бөлісу, файлға сақтау,
 * сыныпқа кодпен тарату және оқушылар нәтижесін көру.
 */
(function (root) {
  'use strict';
  const SJ = (root.SJ = root.SJ || {});
  const { $, el, toast, modal, busy, fmtTime } = SJ.Fx;
  const Store = SJ.Store;

  let parsed = null;
  let result = null;
  let seedShift = 0;
  let parseTimer = null;
  let pollTimer = null;

  const EXAMPLE = [
    'алгоритм — Есепті шешуге арналған әрекеттердің реті',
    'процессор — Компьютердің есептеу құрылғысы',
    'монитор — Ақпаратты көрсететін экран',
    'пернетақта',
    'файл — Дискіде сақталған деректер жиыны',
    'желі — Компьютерлерді байланыстыратын жүйе',
    'браузер — Веб-беттерді ашатын бағдарлама',
    'байт — Сегіз биттен тұратын өлшем бірлігі',
    'сервер — Басқа компьютерлерге қызмет көрсететін компьютер',
    'тышқан',
  ].join('\n');

  function bank() { return SJ.app.lexicon; }

  // ---------------- Талдау ----------------
  function doParse() {
    const text = $('#cText').value;
    parsed = SJ.Custom.parse(text, { bank: bank() });
    Store.saveDraft({ title: $('#cTitle').value, text });
    renderParse();
    return parsed;
  }

  function scheduleParse() {
    clearTimeout(parseTimer);
    parseTimer = setTimeout(doParse, 250);
  }

  function renderParse() {
    const box = $('#cParse');
    box.textContent = '';
    if (!parsed) return;
    const n = parsed.items.length;
    const auto = parsed.items.filter((i) => i.auto).length;
    const line = el('p', { class: 'parse-line' }, [
      el('b', { text: `Дайын сөз: ${n}` }),
      auto ? el('span', { class: 'tag ok', text: `анықтамасы сөздіктен: ${auto}` }) : null,
      parsed.missing.length ? el('span', { class: 'tag warn', text: `анықтамасы жоқ: ${parsed.missing.length}` }) : null,
      parsed.errors.length ? el('span', { class: 'tag bad', text: `қате жол: ${parsed.errors.length}` }) : null,
    ]);
    box.appendChild(line);
    const notes = [];
    for (const e of parsed.errors.slice(0, 6)) notes.push(el('li', { class: 'bad' }, [e.line ? el('b', { text: `${e.line}-жол: ` }) : null, e.msg]));
    for (const w of parsed.warnings.slice(0, 4)) notes.push(el('li', { class: 'warn' }, [el('b', { text: `${w.line}-жол: ` }), w.msg]));
    if (parsed.missing.length) {
      notes.push(el('li', { class: 'warn' }, [
        el('b', { text: 'Анықтамасы жоқ: ' }),
        parsed.missing.slice(0, 12).map((m) => m.w).join(', ') + (parsed.missing.length > 12 ? '…' : ''),
        '. Анықтамасын жазыңыз' + (SJ.app.llm ? ' не «ЖИ ұсынысы» батырмасын басыңыз.' : '.'),
      ]));
    }
    if (notes.length) box.appendChild(el('ul', { class: 'parse-notes' }, notes));
    const autoItems = parsed.items.filter((i) => i.auto);
    if (autoItems.length) {
      box.appendChild(el('details', { class: 'auto-clues' }, [
        el('summary', { text: 'Сөздіктен алынған анықтамалар (тексеріп шығыңыз)' }),
        el('ul', {}, autoItems.slice(0, 40).map((i) => el('li', {}, [el('b', { text: i.w }), ` — ${i.c}`]))),
      ]));
    }
    $('#cSuggest').hidden = !(SJ.app.llm && parsed.missing.length);
    $('#cFillAuto').hidden = !autoItems.length;
  }

  /** Сөздіктен алынған анықтамаларды мәтінге жазып қою (мұғалім өзгерте алуы үшін). */
  function fillAuto() {
    const lines = $('#cText').value.split(/\r?\n/);
    const byLine = new Map(parsed.items.filter((i) => i.auto).map((i) => [i.line, i]));
    const out = lines.map((ln, i) => (byLine.has(i + 1) ? `${ln.trim()} — ${byLine.get(i + 1).c}` : ln));
    $('#cText').value = out.join('\n');
    doParse();
    toast('Анықтамалар мәтінге қойылды: қажет болса өзгертіңіз');
  }

  // ---------------- Сөздіктен қосу ----------------
  function addFromBank() {
    const theme = $('#cTheme').value;
    const count = Number($('#cCount').value) || 10;
    const lex = bank();
    const have = new Set((parsed || doParse()).items.map((i) => i.w).concat(parsed.missing.map((m) => m.w)));
    const pool = [];
    for (let id = 0; id < lex.size; id++) {
      const e = lex.entry(id);
      if (have.has(e.w)) continue;
      if (theme && !lex.inTheme(id, theme)) continue;
      pool.push(id);
    }
    if (!pool.length) { toast('Бұл тақырыпта жаңа сөз қалмады'); return; }
    // кездейсоқ іріктеу (Фишер — Йейтс)
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const add = pool.slice(0, count).map((id) => `${lex.entry(id).w} — ${lex.clueFor(id, theme || null)}`);
    const ta = $('#cText');
    ta.value = (ta.value.trim() ? ta.value.replace(/\s*$/, '\n') : '') + add.join('\n');
    if (!$('#cTitle').value && theme) $('#cTitle').value = lex.themes[theme];
    doParse();
    toast(`${add.length} сөз қосылды`);
  }

  // ---------------- ЖИ көмекшісі ----------------
  async function suggest() {
    const words = (parsed || doParse()).missing.slice(0, 20).map((m) => m.w);
    if (!words.length) return;
    busy(true, 'Тілдік модель анықтама жазып жатыр…');
    const res = await SJ.Fx.api('/api/clues', { body: { words }, timeoutMs: 60000 });
    busy(false);
    if (!res || res.error) { toast(res && res.error ? res.error : 'ЖИ көмекшісі қолжетімсіз'); return; }
    const sugg = res.suggestions || {};
    const body = el('div', { class: 'suggest-list' }, [el('p', { class: 'muted small', text: `Модель: ${res.model || '—'}. Әр сөзге ең дәл анықтаманы таңдаңыз не өзіңіз түзетіңіз. ЖИ қателесуі мүмкін.` })]);
    const inputs = [];
    for (const w of words) {
      const opts = (sugg[w] || []).slice(0, 3);
      const input = el('input', { type: 'text', maxlength: '200', value: opts[0] || '', 'aria-label': `«${w}» анықтамасы` });
      inputs.push([w, input]);
      body.appendChild(el('div', { class: 'suggest-item' }, [
        el('b', { text: w }),
        opts.length ? el('div', { class: 'suggest-opts' }, opts.map((o) => el('button', { type: 'button', class: 'btn sm', text: o, onclick: () => { input.value = o; } }))) : el('p', { class: 'muted small', text: 'Ұсыныс жоқ — өзіңіз жазыңыз' }),
        input,
      ]));
    }
    modal('ЖИ ұсынған анықтамалар', body, [
      { label: 'Бас тарту' },
      { label: 'Мәтінге қою', primary: true, onClick: () => {
        const map = new Map(inputs.map(([w, i]) => [w, i.value.trim()]));
        const lines = $('#cText').value.split(/\r?\n/);
        const lineOf = new Map(parsed.missing.map((m) => [m.line, m.w]));
        $('#cText').value = lines.map((ln, i) => {
          const w = lineOf.get(i + 1);
          const c = w && map.get(w);
          return c ? `${ln.trim()} — ${c}` : ln;
        }).join('\n');
        doParse();
      } },
    ], { wide: true });
  }

  // ---------------- Тізімдер ----------------
  function renderLists() {
    const sel = $('#cLists');
    sel.textContent = '';
    const lists = Store.lists();
    sel.appendChild(el('option', { value: '', text: lists.length ? `Сақталған тізімдер (${lists.length})` : 'Сақталған тізім жоқ' }));
    for (const l of lists) sel.appendChild(el('option', { value: l.title, text: l.title }));
    $('#cDelList').disabled = true;
  }

  function loadList() {
    const t = $('#cLists').value;
    $('#cDelList').disabled = !t;
    if (!t) return;
    const l = Store.lists().find((x) => x.title === t);
    if (!l) return;
    $('#cTitle').value = l.title;
    $('#cText').value = l.text;
    doParse();
    toast(`«${l.title}» тізімі ашылды`);
  }

  // ---------------- Құрастыру ----------------
  async function buildNow(shift) {
    const p = doParse();
    if (p.errors.length) { toast('Алдымен қате жолдарды түзетіңіз'); return; }
    if (p.items.length < 2) { toast('Анықтамасы бар кемінде 2 сөз жазыңыз'); return; }
    seedShift = shift ? seedShift + 1 : 0;
    busy(true, 'Сөздер торға орналастырылып жатыр…');
    await new Promise((r) => setTimeout(r, 30));
    const t0 = performance.now();
    const title = $('#cTitle').value.trim();
    const seed = seedShift ? Math.floor(Math.random() * 1e9) : undefined;
    result = SJ.Custom.build(p.items, { title, letterFreq: bank().meta.letterFreq, seed, timeLimitMs: 4000 });
    const ms = performance.now() - t0;
    busy(false);
    if (result.error) { toast(result.error, 3500); return; }
    Store.bump('created');
    SJ.Achievements.announce(SJ.Achievements.evaluate());
    renderResult(ms);
  }

  function miniGrid(puzzle) {
    const g = el('div', { class: 'mini-board' });
    g.style.setProperty('--n', puzzle.cols);
    g.style.aspectRatio = `${puzzle.cols} / ${puzzle.rows}`;
    const starts = new Map();
    puzzle.words.forEach((w) => starts.set(w.r * puzzle.cols + w.c, w.num));
    puzzle.grid.forEach((row, r) => {
      [...row].forEach((ch, c) => {
        if (ch === '#') { g.appendChild(el('div', { class: 'cell void' })); return; }
        const k = r * puzzle.cols + c;
        g.appendChild(el('div', { class: 'cell open' }, [starts.has(k) ? el('span', { class: 'num', text: starts.get(k) }) : null, el('span', { class: 'ch', text: SJ.Alphabet.upper(ch) })]));
      });
    });
    return g;
  }

  function renderResult(ms) {
    const card = $('#cResult');
    card.classList.remove('hidden');
    const p = result.puzzle;
    $('#cPreview').textContent = '';
    $('#cPreview').appendChild(miniGrid(p));
    const all = result.placed === result.total;
    $('#cSummary').textContent = '';
    $('#cSummary').appendChild(el('p', {}, [
      el('b', { text: `${result.total} сөздің ${result.placed}-і орналасты` }),
      ` · ${p.rows}×${p.cols} тор · ${Math.round(ms)} мс`,
    ]));
    if (!all) {
      $('#cSummary').appendChild(el('p', { class: 'warn-text', text: `Орналаспаған сөздер: ${result.unplaced.join(', ')}. Олардың әріптері басқа сөздермен қиылыспады не тор толып қалды — ортақ әрпі бар сөз қосып көріңіз не «Басқа нұсқа» батырмасын басыңыз.` }));
    }
    $('#cRoom').hidden = !SJ.app.server;
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function play() {
    if (!result) return;
    SJ.app.playPuzzle(result.puzzle, { custom: result.puzzle.custom.title || 'Менің сөзжұмбағым' });
  }

  function saveFile() {
    if (!result) return;
    const data = { app: 'sozjumbaq', version: 1, kind: 'custom', puzzle: SJ.Custom.compact(result.puzzle), list: $('#cText').value };
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const name = (result.puzzle.custom.title || 'sozjumbaq').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 50) || 'sozjumbaq';
    const a = el('a', { href: URL.createObjectURL(blob), download: `${name}.json` });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /** Файлдан сөзжұмбақ ашу: «Құрастыру» беті сақтаған не ойын экранынан экспортталған JSON. */
  function openFile(file) {
    if (!file) return;
    if (file.size > 400000) { toast('Файл тым үлкен'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      let data;
      try { data = JSON.parse(String(reader.result)); } catch (e) { toast('Файл оқылмады: JSON емес'); return; }
      const puzzle = SJ.app.puzzleFromData(data);
      if (!puzzle) { toast('Файлдағы сөзжұмбақ тексерістен өтпеді'); return; }
      if (data && typeof data.list === 'string') { $('#cText').value = data.list; if (puzzle.custom) $('#cTitle').value = puzzle.custom.title || ''; doParse(); }
      SJ.app.playPuzzle(puzzle, { custom: (puzzle.custom && puzzle.custom.title) || 'Файлдан ашылған сөзжұмбақ' });
    };
    reader.readAsText(file);
  }

  // ---------------- Сынып (сервер) ----------------
  async function toClass() {
    if (!result || !SJ.app.server) return;
    const title = result.puzzle.custom.title || 'Сөзжұмбақ';
    busy(true, 'Сыныпқа таратылып жатыр…');
    const res = await SJ.Fx.api('/api/rooms', { body: { title, puzzle: SJ.Custom.compact(result.puzzle) } });
    busy(false);
    if (!res || res.error) { toast(res && res.error ? res.error : 'Сервер қолжетімсіз'); return; }
    Store.addRoom({ code: res.code, key: res.key, title, words: result.puzzle.words.length });
    Store.bump('rooms');
    renderRooms();
    showRoomCode(res.code, title);
  }

  function roomUrl(code) {
    const b = SJ.Share.anyUrl();
    return b ? `${b}#room=${code}` : null;
  }

  function showRoomCode(code, title) {
    const url = roomUrl(code);
    const body = el('div', { class: 'room-code-box' }, [
      el('p', { text: 'Оқушылар басты беттегі «Кодпен ашу» өрісіне осы кодты жазады:' }),
      el('div', { class: 'room-code', text: code }),
      url ? el('p', { class: 'muted small' }, ['Немесе сілтеме: ', el('code', { text: url })]) : null,
      SJ.Share.linkScope() === 'local' ? el('p', { class: 'warn-text small', text: 'Сервер «localhost» мекенжайымен ашылған. Оқушылардың құрылғылары қосылуы үшін серверді HOST=0.0.0.0 арқылы іске қосып, компьютердің IP мекенжайын беріңіз (нұсқаулықты қараңыз).' }) : null,
    ]);
    modal(`«${title}» сыныпқа таратылды`, body, [
      { label: 'Сілтемені көшіру', onClick: async () => { if (url && await SJ.Share.copy(url)) toast('Көшірілді'); else SJ.Share.showCopyBox('Сілтеме', url || code); } },
      { label: 'Нәтижелерді ашу', primary: true, onClick: () => openResults(code) },
    ]);
  }

  function renderRooms() {
    const box = $('#cRooms');
    const rooms = Store.rooms();
    $('#cRoomsCard').classList.toggle('hidden', !rooms.length);
    box.textContent = '';
    for (const r of rooms) {
      box.appendChild(el('li', {}, [
        el('span', { class: 'room-tag', text: r.code }),
        el('span', { class: 'grow', text: `${r.title} · ${new Date(r.at).toLocaleDateString('kk-KZ')}` }),
        el('button', { type: 'button', class: 'btn sm', text: 'Нәтижелер', onclick: () => openResults(r.code) }),
        el('button', { type: 'button', class: 'btn sm ghost', text: 'Код', onclick: () => showRoomCode(r.code, r.title) }),
        el('button', { type: 'button', class: 'btn sm ghost', 'aria-label': `${r.code} тізімнен алып тастау`, text: '✕', onclick: () => { Store.deleteRoom(r.code); renderRooms(); } }),
      ]));
    }
  }

  async function openResults(code) {
    const room = Store.rooms().find((r) => r.code === code);
    if (!room) return;
    const table = el('table', { class: 'tbl' });
    const note = el('p', { class: 'muted small', text: 'Жүктелуде…' });
    const body = el('div', {}, [note, el('div', { class: 'table-wrap' }, [table])]);
    const load = async () => {
      const res = await SJ.Fx.api(`/api/rooms/${code}/results?key=${encodeURIComponent(room.key)}`);
      if (!res || res.error) { note.textContent = res && res.error ? res.error : 'Сервер қолжетімсіз'; return; }
      note.textContent = `Қосылды: ${res.joined} · шешті: ${res.rows.filter((x) => x.solved).length} · ${new Date().toLocaleTimeString('kk-KZ')} күйі бойынша (әр 5 секунд сайын жаңарады)`;
      table.textContent = '';
      table.appendChild(el('tr', {}, ['#', 'Оқушы', 'Күйі', 'Уақыт', 'Көмек', 'Ұпай'].map((h, i) => el('th', { class: i >= 3 ? 'num' : '', text: h }))));
      if (!res.rows.length) table.appendChild(el('tr', {}, [el('td', { colspan: '6', class: 'muted', text: 'Әзірге ешкім қосылмады' })]));
      res.rows.forEach((x, i) => table.appendChild(el('tr', { class: x.solved && i === 0 ? 'best' : '' }, [
        el('td', { text: x.solved ? String(i + 1) : '—' }), el('td', { text: x.name }),
        el('td', { text: x.solved ? 'шешті' : 'шешіп жатыр' }),
        el('td', { class: 'num', text: x.solved ? fmtTime(x.timeMs) : '—' }),
        el('td', { class: 'num', text: x.solved ? String(x.hints) : '—' }),
        el('td', { class: 'num', text: x.solved ? String(x.score) : '—' }),
      ])));
    };
    clearInterval(pollTimer);
    modal(`Нәтижелер · ${room.title} · ${code}`, body, [{ label: 'Жабу', primary: true }], {
      wide: true,
      onClose: () => clearInterval(pollTimer),
    });
    await load();
    pollTimer = setInterval(load, 5000);
  }

  // ---------------- Іске қосу ----------------
  function init() {
    const lex = bank();
    const sel = $('#cTheme');
    sel.appendChild(el('option', { value: '', text: 'Кез келген тақырып' }));
    Object.entries(lex.themes).sort((a, b) => a[1].localeCompare(b[1], 'kk')).forEach(([code, name]) => sel.appendChild(el('option', { value: code, text: name })));
    const d = Store.draft();
    $('#cTitle').value = d.title;
    $('#cText').value = d.text;
    $('#cText').addEventListener('input', scheduleParse);
    $('#cTitle').addEventListener('input', scheduleParse);
    const setExample = () => {
      $('#cTitle').value = 'Информатика терминдері';
      $('#cText').value = EXAMPLE;
      doParse();
    };
    $('#cExample').addEventListener('click', () => {
      if (!$('#cText').value.trim()) { setExample(); return; }
      modal('Мысалды қою', 'Жазылған мәтін мысалмен ауыстырылады. Жалғастырасыз ба?', [
        { label: 'Бас тарту' }, { label: 'Ауыстыру', primary: true, onClick: setExample },
      ]);
    });
    $('#cAddBank').addEventListener('click', addFromBank);
    $('#cSuggest').addEventListener('click', suggest);
    $('#cFillAuto').addEventListener('click', fillAuto);
    $('#cSaveList').addEventListener('click', () => {
      if (!$('#cText').value.trim()) { toast('Тізім бос'); return; }
      const t = Store.saveList($('#cTitle').value, $('#cText').value);
      renderLists();
      toast(`«${t}» сақталды`);
    });
    $('#cLists').addEventListener('change', loadList);
    $('#cDelList').addEventListener('click', () => {
      const t = $('#cLists').value;
      if (!t) return;
      Store.deleteList(t);
      renderLists();
      toast(`«${t}» өшірілді`);
    });
    $('#cBuild').addEventListener('click', () => buildNow(false));
    $('#cRebuild').addEventListener('click', () => buildNow(true));
    $('#cPlay').addEventListener('click', play);
    $('#cPrint').addEventListener('click', () => { if (result) SJ.Game.printPuzzle(result.puzzle, { answers: $('#cPrintAns').checked }); });
    $('#cShare').addEventListener('click', () => { if (result) SJ.Share.sharePuzzle(result.puzzle, `«${result.puzzle.custom.title || 'Сөзжұмбақ'}» сөзжұмбағын шешіп көріңіз:`); });
    $('#cFile').addEventListener('click', saveFile);
    $('#cOpenFile').addEventListener('change', (e) => { openFile(e.target.files[0]); e.target.value = ''; });
    $('#cRoom').addEventListener('click', toClass);
    renderLists();
    renderRooms();
    if (d.text) doParse();
  }

  function enter() {
    $('#cRoom').hidden = !(SJ.app.server && result);
    $('#cRoomsCard').classList.toggle('hidden', !Store.rooms().length);
    if (parsed) renderParse();
  }

  SJ.Create = { init, enter, miniGrid };
})(typeof self !== 'undefined' ? self : this);
