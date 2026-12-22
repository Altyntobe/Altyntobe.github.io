/**
 * share.js — бөлісу: сөзжұмбақ сілтемесі мен коды, алмасу буфері, Web Share API.
 */
(function (root) {
  'use strict';
  const SJ = (root.SJ = root.SJ || {});

  /** Сілтеменің кімге ашылатыны: public — интернет, lan — жергілікті желі, local — тек осы компьютер, file — сілтеме жоқ. */
  function linkScope() {
    const l = root.location;
    if (!/^https?:$/.test(l.protocol)) return 'file';
    // Басқа беттің ішіне ендірілген (iframe) болса, мекенжайы сыртқа берілмейді: тек код
    let embedded = false;
    try { embedded = root.top !== root.self; } catch (e) { embedded = true; }
    if (embedded) return 'embedded';
    const h = l.hostname;
    if (h === 'localhost' || /^127\./.test(h) || h === '[::1]') return 'local';
    if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.endsWith('.local')) return 'lan';
    return 'public';
  }

  /** Беттің жалпыға ортақ мекенжайы (файлдан не тек осы компьютерде ашылса — null). */
  function baseUrl() {
    const l = root.location;
    return linkScope() === 'public' || linkScope() === 'lan' ? l.origin + l.pathname : null;
  }

  /** Жергілікті желідегі не интернеттегі мекенжай (localhost-ты да қоса; ендірілген бетте — null). */
  function anyUrl() {
    const l = root.location;
    const scope = linkScope();
    return scope === 'file' || scope === 'embedded' ? null : l.origin + l.pathname;
  }

  async function puzzleCode(puzzle) {
    return SJ.Custom.encodeShare(SJ.Custom.compact(puzzle));
  }

  /** Сөзжұмбақтың коды және сілтемесі. */
  async function puzzleLink(puzzle) {
    const code = await puzzleCode(puzzle);
    const b = anyUrl();
    return { code, url: b ? `${b}#play=${code}` : null, scope: linkScope() };
  }

  async function copy(text) {
    try {
      if (root.navigator.clipboard && root.navigator.clipboard.writeText) {
        await root.navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* ендірілген бетте буфер жабық болуы мүмкін */ }
    return false;
  }

  /** Мәтінді белгілеп көшіруге болатын терезе (буфер қолжетімсіз болғанда). */
  function showCopyBox(title, text, note) {
    const { el, modal } = SJ.Fx;
    const ta = el('textarea', { class: 'copy-area', rows: '5', readonly: 'readonly' });
    ta.value = text;
    modal(title, el('div', {}, [note ? el('p', { class: 'muted small', text: note }) : null, ta]), [{ label: 'Жабу', primary: true }]);
    setTimeout(() => { ta.focus(); ta.select(); }, 30);
  }

  /** Телефонда — жүйенің «Бөлісу» терезесі, компьютерде — алмасу буферіне көшіру. */
  async function share(data) {
    const nav = root.navigator;
    if (nav.share && (!data.url || /^https?:/.test(data.url))) {
      try {
        await nav.share(data);
        return 'shared';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancel';
      }
    }
    const text = [data.text, data.url].filter(Boolean).join('\n');
    if (await copy(text)) { SJ.Fx.toast('Алмасу буферіне көшірілді'); return 'copied'; }
    showCopyBox('Бөлісу', text, 'Мәтінді белгілеп, көшіріңіз.');
    return 'shown';
  }

  /** Сөзжұмбақты (кез келгенін) досқа жіберу: сілтеме не код. */
  async function sharePuzzle(puzzle, extraText) {
    const { el, modal, toast } = SJ.Fx;
    const link = await puzzleLink(puzzle);
    const title = (puzzle.custom && puzzle.custom.title) || 'Сөзжұмбақ';
    const body = el('div', {});
    if (link.url) {
      const urlBox = el('input', { class: 'copy-line', type: 'text', readonly: 'readonly', value: link.url, 'aria-label': 'Сілтеме' });
      body.appendChild(el('p', { text: 'Сілтемені ашқан адам дәл осы сөзжұмбақты алады.' }));
      body.appendChild(urlBox);
      if (link.scope === 'local') body.appendChild(el('p', { class: 'muted small', text: 'Бағдарлама «localhost» мекенжайымен ашылған: сілтеме тек осы компьютерде ашылады. Сыныптағы құрылғыларға серверді HOST=0.0.0.0 арқылы қосып, компьютердің IP мекенжайын беріңіз.' }));
      if (link.scope === 'lan') body.appendChild(el('p', { class: 'muted small', text: 'Сілтеме осы жергілікті желідегі (сыныптағы) құрылғыларда ашылады.' }));
    } else {
      body.appendChild(el('p', { text: link.scope === 'embedded'
        ? 'Төмендегі кодты көшіріп, досыңызға жіберіңіз: ол бағдарламаның басты бетіндегі «Кодпен ашу» өрісіне қояды.'
        : 'Бағдарлама файлдан ашылған, сондықтан сілтеме жасалмайды. Төмендегі кодты көшіріп жіберіңіз: оны басты беттегі «Кодпен ашу» өрісіне қояды.' }));
    }
    const codeBox = el('textarea', { class: 'copy-area', rows: '3', readonly: 'readonly', 'aria-label': 'Сөзжұмбақ коды' });
    codeBox.value = link.code;
    body.appendChild(el('details', { class: 'code-details', open: !link.url }, [el('summary', { text: `Сөзжұмбақ коды (${link.code.length} таңба)` }), codeBox]));
    const actions = [{ label: 'Жабу' }];
    actions.push({ label: link.url ? 'Сілтемені көшіру' : 'Кодты көшіру', primary: true, keepOpen: true, onClick: async () => {
      const text = link.url || link.code;
      if (await copy(extraText && link.url ? `${extraText}\n${text}` : text)) { toast('Көшірілді'); SJ.Fx.closeModal(); } else { (link.url ? body.querySelector('.copy-line') : codeBox).select(); toast('Белгіленген мәтінді көшіріңіз'); }
    } });
    if (link.url && root.navigator.share) {
      actions.splice(1, 0, { label: 'Бөлісу', onClick: () => share({ title, text: extraText || title, url: link.url }) });
    }
    modal(`«${title}» — бөлісу`, body, actions);
    SJ.Store.bump('shared');
  }

  SJ.Share = { baseUrl, anyUrl, linkScope, puzzleCode, puzzleLink, copy, share, sharePuzzle, showCopyBox };
})(typeof self !== 'undefined' ? self : this);
