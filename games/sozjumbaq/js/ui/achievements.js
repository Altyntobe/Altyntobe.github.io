/**
 * achievements.js — жетістік белгілері және «күннің сөзжұмбағы» сериясы.
 *
 * Белгілер ойыншының өз статистикасынан (localStorage) есептеледі: сервер қажет емес.
 */
(function (root) {
  'use strict';
  const SJ = (root.SJ = root.SJ || {});

  const LIST = [
    { id: 'first', icon: '🌱', name: 'Алғашқы қадам', desc: 'Алғашқы сөзжұмбақты шешу' },
    { id: 'ten', icon: '📚', name: 'Ізденімпаз', desc: '10 сөзжұмбақ шешу' },
    { id: 'fifty', icon: '🏅', name: 'Тәжірибелі', desc: '50 сөзжұмбақ шешу' },
    { id: 'nohint', icon: '🧠', name: 'Өз күшіммен', desc: 'Сөзжұмбақты бірде-бір көмексіз шешу' },
    { id: 'fast', icon: '⚡', name: 'Жүйрік', desc: '15×15 торды 5 минутқа жетпей шешу' },
    { id: 'peak', icon: '🏔', name: 'Шыңға шығу', desc: '21×21 «қиын» торды шешу' },
    { id: 'streak3', icon: '🔥', name: 'Үш күн қатарынан', desc: 'Күннің сөзжұмбағын 3 күн қатарынан шешу' },
    { id: 'streak7', icon: '🌟', name: 'Апта бойы', desc: 'Күннің сөзжұмбағын 7 күн қатарынан шешу' },
    { id: 'words100', icon: '💬', name: 'Сөз қоры', desc: '100 түрлі сөзді көмексіз табу' },
    { id: 'master25', icon: '🎓', name: 'Меңгеру', desc: '25 сөзді толық меңгеру (бірнеше рет қатесіз табу)' },
    { id: 'themes5', icon: '🧭', name: 'Саяхатшы', desc: '5 түрлі тақырыптың сөзжұмбағын шешу' },
    { id: 'review', icon: '🔁', name: 'Қайталау — оқу анасы', desc: 'Қайталау сөзжұмбағын шешу' },
    { id: 'creator', icon: '✏️', name: 'Құрастырушы', desc: 'Өз сөздеріңізден сөзжұмбақ құрастыру' },
    { id: 'friend', icon: '🤝', name: 'Досқа сыйлық', desc: 'Сөзжұмбақпен бөлісу' },
  ];

  function dateKey(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** Қатарынан шешілген күндер саны (бүгін әлі шешілмесе — кешеден бастап). */
  function streak(daily, todayStr) {
    const map = daily || {};
    const day = new Date((todayStr || dateKey(new Date())) + 'T12:00:00');
    if (!map[dateKey(day)]) day.setDate(day.getDate() - 1);
    let n = 0;
    while (map[dateKey(day)]) { n++; day.setDate(day.getDate() - 1); }
    return n;
  }

  /** Шарттарды тексеріп, жаңа ашылған белгілерді қайтарады. */
  function evaluate() {
    const Store = SJ.Store;
    const st = Store.stats();
    const c = Store.counters();
    const prog = Store.progress();
    const sum = SJ.Learner.summary(prog);
    const found = Object.values(prog).filter((p) => p && p.ok > 0).length;
    const themes = new Set(st.history.filter((h) => h.theme).map((h) => h.theme));
    const s = streak(st.daily);
    const got = [];
    if (st.completed >= 1) got.push('first');
    if (st.completed >= 10) got.push('ten');
    if (st.completed >= 50) got.push('fifty');
    if (st.history.some((h) => h.hints === 0)) got.push('nohint');
    if (st.history.some((h) => h.size === 15 && h.timeMs < 300000)) got.push('fast');
    if (st.history.some((h) => h.size === 21 && h.difficulty === 'hard')) got.push('peak');
    if (s >= 3) got.push('streak3');
    if (s >= 7) got.push('streak7');
    if (found >= 100) got.push('words100');
    if (sum.mastered >= 25) got.push('master25');
    if (themes.size >= 5) got.push('themes5');
    if (c.reviews >= 1) got.push('review');
    if (c.created >= 1) got.push('creator');
    if (c.shared >= 1) got.push('friend');
    return Store.unlock(got);
  }

  /** Жаңа белгілер туралы хабар. */
  function announce(fresh) {
    if (!fresh || !fresh.length) return;
    const items = fresh.map((id) => LIST.find((a) => a.id === id)).filter(Boolean);
    SJ.Fx.toast(`Жаңа жетістік: ${items.map((a) => `${a.icon} ${a.name}`).join(', ')}`, 4200);
  }

  function render(box) {
    const { el } = SJ.Fx;
    const have = SJ.Store.achievements();
    box.textContent = '';
    for (const a of LIST) {
      const on = !!have[a.id];
      box.appendChild(el('div', { class: 'badge' + (on ? ' on' : ''), title: on ? `${a.desc} · ${have[a.id]}` : a.desc }, [
        el('span', { class: 'badge-icon', 'aria-hidden': 'true', text: a.icon }),
        el('span', { class: 'badge-name', text: a.name }),
        el('span', { class: 'badge-desc', text: on ? `Алынды: ${have[a.id]}` : a.desc }),
      ]));
    }
    return LIST.filter((a) => have[a.id]).length;
  }

  SJ.Achievements = { LIST, evaluate, announce, render, streak, dateKey };
})(typeof self !== 'undefined' ? self : this);
