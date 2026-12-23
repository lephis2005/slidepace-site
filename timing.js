// SlidePace, calculateur de minutage (presentation-timing-calculator.html et fr/calculateur-minutage-presentation.html).
// Tout se calcule dans la page : aucun envoi, aucun cookie, aucun enregistrement. Les textes affichés sont dans la page
// (éléments data-text de #timing-texts) : une langue de plus ne demande qu'une page de plus.
(function () {
  'use strict';

  const MAX_ROWS = 50;
  const MAX_MINUTES = 600;
  const MAX_AVAILABLE = 1440;
  const DAY = 1440;

  // Nombre entier de 1 à max, écrit en chiffres seulement ; sinon null (vide, négatif, décimal, texte).
  function whole(value, max) {
    const text = String(value ?? '').trim();
    if (!/^[0-9]{1,4}$/.test(text)) return null;
    const n = Number(text);
    return n >= 1 && n <= max ? n : null;
  }

  // Heure « HH:MM » en minutes depuis minuit ; sinon null.
  function clock(value) {
    const m = /^([01][0-9]|2[0-3]):([0-5][0-9])$/.exec(String(value ?? '').trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }

  // Une ligne vide (ni nom ni durée) est ignorée ; un nom sans durée lisible, ou une durée illisible, va dans « ignored »
  // et n'entre pas dans le total. start et end : minutes depuis minuit du premier jour (1440 et plus : jour suivant).
  function compute({ start, available, rows }) {
    const first = clock(start);
    const availableText = String(available ?? '').trim();
    const limit = whole(availableText, MAX_AVAILABLE);
    const parts = [];
    const ignored = [];
    let total = 0;
    rows.slice(0, MAX_ROWS).forEach((row, i) => {
      const name = String(row.name ?? '').trim();
      const typed = String(row.minutes ?? '').trim();
      if (!name && !typed) return;
      const minutes = whole(typed, MAX_MINUTES);
      if (minutes === null) {
        ignored.push(i + 1);
        return;
      }
      parts.push({
        row: i + 1,
        name,
        minutes,
        start: first === null ? null : first + total,
        end: first === null ? null : first + total + minutes,
      });
      total += minutes;
    });
    return {
      parts,
      ignored,
      total,
      startValid: first !== null,
      end: first === null || !parts.length ? null : first + total,
      availableValid: availableText === '' || limit !== null,
      margin: limit === null || !parts.length ? null : limit - total,
    };
  }

  globalThis.SlidePaceTiming = Object.freeze({ MAX_ROWS, MAX_MINUTES, MAX_AVAILABLE, compute });

  if (typeof document === 'undefined') return;
  const root = document.getElementById('timing');
  if (!root) return;

  const $ = (id) => document.getElementById(id);
  const texts = {};
  for (const el of document.querySelectorAll('#timing-texts [data-text]')) texts[el.dataset.text] = el.textContent;
  const say = (key, values = {}) => texts[key].replace(/\{(\w+)\}/g, (all, name) => (name in values ? String(values[name]) : all));

  const format = new Intl.DateTimeFormat(document.documentElement.lang, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  function time(minutes) {
    const text = format.format(new Date((minutes % DAY) * 60000));
    const day = Math.floor(minutes / DAY);
    return day ? say('day', { time: text, n: day }) : text;
  }
  function duration(minutes) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return say(h && m ? 'hoursMinutes' : h ? 'hours' : 'minutes', { h, m });
  }

  const body = $('timing-rows');
  const template = $('timing-row');
  const title = $('timing-title');
  const start = $('timing-start');
  const available = $('timing-available');
  const add = $('timing-add');
  const print = $('timing-print');
  const rowsNow = () => [...body.children];
  const field = (row, name) => row.querySelector(`[data-field="${name}"]`);

  function addRow(name = '', minutes = '') {
    if (body.children.length >= MAX_ROWS) return null;
    const row = template.content.firstElementChild.cloneNode(true);
    field(row, 'name').value = name;
    field(row, 'minutes').value = minutes;
    body.append(row);
    return row;
  }

  function show(id, text) {
    const el = $(id);
    if (el.textContent !== text) el.textContent = text; // annoncé par un lecteur d'écran seulement s'il change
    el.hidden = text === '';
  }

  function render() {
    const rows = rowsNow();
    const result = compute({
      start: start.value,
      available: available.value,
      rows: rows.map((row) => ({ name: field(row, 'name').value, minutes: field(row, 'minutes').value })),
    });
    rows.forEach((row, i) => {
      const n = i + 1;
      field(row, 'number').textContent = String(n);
      field(row, 'name').setAttribute('aria-label', say('nameLabel', { n }));
      field(row, 'minutes').setAttribute('aria-label', say('minutesLabel', { n }));
      field(row, 'remove').setAttribute('aria-label', say('removeLabel', { n }));
      field(row, 'minutes').setAttribute('aria-invalid', String(result.ignored.includes(n)));
    });
    start.setAttribute('aria-invalid', String(!result.startValid));
    available.setAttribute('aria-invalid', String(!result.availableValid));

    const full = rows.length >= MAX_ROWS;
    add.disabled = full;
    show('timing-limit', full ? say('limit', { n: MAX_ROWS }) : '');

    const problems = [];
    if (!result.startValid) problems.push(say('startInvalid'));
    if (!result.availableValid) problems.push(say('availableInvalid', { n: MAX_AVAILABLE }));
    if (result.ignored.length) problems.push(say('ignored', { s: result.ignored.length > 1 ? 's' : '', list: result.ignored.join(', '), n: MAX_MINUTES }));
    show('timing-problems', problems.join(' '));

    const total = !result.parts.length
      ? say('empty')
      : result.end === null
        ? say('total', { total: duration(result.total) })
        : say('totalEnd', { total: duration(result.total), end: time(result.end) });
    show('timing-total', total);

    const margin = result.margin;
    show('timing-margin', margin === null ? '' : margin === 0 ? say('exact') : margin > 0 ? say('left', { margin: duration(margin) }) : say('over', { margin: duration(-margin) }));
    $('timing-margin').className = margin !== null && margin < 0 ? 'status-err' : 'status-ok';

    // Déroulé : la saisie est posée comme texte, jamais comme HTML.
    const ready = result.startValid && result.parts.length > 0;
    $('timing-sheet').hidden = !ready;
    print.disabled = !ready;
    show('timing-sheet-title', title.value.trim());
    $('timing-sheet-rows').replaceChildren(
      ...(ready ? result.parts : []).map((part) => {
        const line = document.createElement('tr');
        const cells = [time(part.start), time(part.end), part.name || say('unnamed', { n: part.row }), duration(part.minutes)];
        cells.forEach((text) => {
          const cell = document.createElement('td');
          cell.textContent = text;
          line.append(cell);
        });
        return line;
      })
    );
  }

  root.addEventListener('input', render);
  add.addEventListener('click', () => {
    const row = addRow();
    render();
    if (row) field(row, 'name').focus();
  });
  $('timing-clear').addEventListener('click', () => {
    title.value = '';
    start.value = start.defaultValue;
    available.value = '';
    body.replaceChildren();
    const row = addRow();
    render();
    field(row, 'name').focus();
  });
  print.addEventListener('click', () => window.print());
  body.addEventListener('click', (event) => {
    const button = event.target.closest('[data-field="remove"]');
    if (!button) return;
    const row = button.closest('tr');
    const i = rowsNow().indexOf(row);
    row.remove();
    if (!body.children.length) addRow();
    render();
    field(rowsNow()[Math.min(i, body.children.length - 1)], 'name').focus();
  });
  // Entrée : ligne suivante, créée s'il n'y en a pas.
  body.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || !event.target.matches('input')) return;
    event.preventDefault();
    const row = event.target.closest('tr');
    const next = row.nextElementSibling || addRow();
    if (!next) return;
    render();
    field(next, 'name').focus();
  });

  for (const li of document.querySelectorAll('#timing-example li')) addRow(li.textContent, li.dataset.minutes);
  render();
  root.hidden = false;
})();
