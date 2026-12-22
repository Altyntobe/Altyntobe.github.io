/**
 * keyboard.js — экрандағы қазақ пернетақтасы (42 әріп).
 *
 * Телефонда жүйелік пернетақтада қазақ әріптері жиі болмайды, сондықтан ойында өз
 * пернетақтамыз бар: бірінші жолда қазаққа тән 9 әріп, қалғаны — стандарт ретпен.
 */
(function (root) {
  'use strict';
  const SJ = (root.SJ = root.SJ || {});

  const ROWS = [
    'әіңғүұқөһ',
    'йцукенгшщзхъ',
    'фывапролджэ',
    'ячсмитьбюё',
  ];

  function mount(container, onKey) {
    container.textContent = '';
    ROWS.forEach((row, ri) => {
      const line = document.createElement('div');
      line.className = 'kbd-row';
      for (const ch of row) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = ch;
        b.setAttribute('aria-label', `${ch} әрпі`);
        if (ri === 0) b.className = 'kz';
        b.addEventListener('click', () => onKey(ch));
        line.appendChild(b);
      }
      if (ri === ROWS.length - 1) {
        const back = document.createElement('button');
        back.type = 'button';
        back.className = 'wide';
        back.textContent = '⌫';
        back.setAttribute('aria-label', 'Өшіру');
        back.addEventListener('click', () => onKey('back'));
        line.appendChild(back);
      }
      container.appendChild(line);
    });
  }

  SJ.Keyboard = { mount, ROWS };
})(typeof self !== 'undefined' ? self : this);
