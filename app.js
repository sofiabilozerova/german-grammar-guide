// СПИСОК ГОТОВЫХ ФАЙЛОВ В ПАПКЕ texts/ (дописывай новые номера через запятую: [1, 2, 3...])
const AVAILABLE_PARTS = [1, 2];

// Полное древовидное оглавление учебника (из ТЗ)
const FULL_TOC_SCHEMA = [
  {
    part: 'Часть I. Морфология',
    chapters: [
      {
        code: '1', title: '1. Имя существительное',
        children: [
          {
            code: '1.1', title: '1.1. Артикль (Artikel)',
            children: [
              { code: '1.1.1', title: '1.1.1. Функция артикля' },
              { code: '1.1.2', title: '1.1.2. Склонение артикля' },
              { code: '1.1.3(1)', title: '1.1.3(1). Определённый (der/die/das)' },
              { code: '1.1.3(2)', title: '1.1.3(2). Неопределённый (ein/eine)' },
              { code: '1.1.3(3)', title: '1.1.3(3). Нулевой артикль' }
            ]
          },
          {
            code: '1.2', title: '1.2. Грамматический род (Genus)',
            children: [
              { code: '1.2.1', title: '1.2.1. Род по значению' },
              { code: '1.2.2', title: '1.2.2. Род по форме слова' },
              { code: '1.2.3', title: '1.2.3–1.2.6. Особые случаи рода' }
            ]
          },
          {
            code: '1.3', title: '1.3. Склонение существительных',
            children: [
              { code: '1.3.1', title: '1.3.1–1.3.4. Типы склонения I–IV' },
              { code: '1.3.5', title: '1.3.5. Имена и география' },
              { code: '1.3.6', title: '1.3.6–1.3.7. Мн. число и падежи' }
            ]
          },
          {
            code: '1.4', title: '1.4. Множественное число (Plural)',
            children: [
              { code: '1.4.1', title: '1.4.1. Типы I–V образования Plural' },
              { code: '1.4.2', title: '1.4.2–1.4.6. Особые случаи и омонимы' }
            ]
          }
        ]
      },
      {
        code: '2', title: '2. Глагол (Verb)',
        children: [
          { code: '2.1', title: '2.1. Основные формы (Grundformen)' },
          { code: '2.2', title: '2.2. Спряжение (Konjugation)' },
          { code: '2.3', title: '2.3. Временные формы (Zeitformen)' },
          { code: '2.4', title: '2.4. Пассив (Vorgangs- / Zustandspassiv)' },
          { code: '2.5', title: '2.5. Конъюнктив (Konjunktiv)' },
          { code: '2.6', title: '2.6. Императив (Imperativ)' },
          { code: '2.7', title: '2.7. Модальные глаголы и lassen' },
          { code: '2.8', title: '2.8–2.9. Возвратные и безличные' },
          { code: '2.10', title: '2.10. Инфинитив и партиципы' },
          { code: '2.11', title: '2.11. Управление глаголов' }
        ]
      },
      { code: '3', title: '3. Местоимение (Pronomen)' },
      { code: '4', title: '4. Имя прилагательное (Adjektiv)' },
      { code: '5', title: '5. Наречие (Adverb)' },
      { code: '6', title: '6. Имя числительное (Numerale)' },
      { code: '7', title: '7. Словообразование (Wortbildung)' }
    ]
  },
  {
    part: 'Часть II. Синтаксис',
    chapters: [
      { code: '8', title: '8. Главное предложение' },
      { code: '9', title: '9. Сложносочинённое предложение' },
      { code: '10', title: '10. Придаточные предложения' },
      { code: '11', title: '11. Отрицание (Negation)' },
      { code: '12', title: '12. Предлог (Präposition)' },
      { code: '13', title: '13. Союзы (Konjunktionen)' },
      { code: '14', title: '14. Частицы (Partikeln)' },
      { code: '15', title: '15. Междометия и таблицы' }
    ]
  }
];

const storage = {
  get(key, fallback) {
    try {
      const val = localStorage.getItem(key);
      return val ? JSON.parse(val) : fallback;
    } catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
};

let bookmarks = storage.get('tagil_bookmarks', []);
let userNotes = storage.get('tagil_notes', {});
let sheets = []; // Отдельные листы конспекта (по крупным темам: 1.1, 1.1.3(1), 1.1.3(2) и т.д.)
let currentSheetIdx = 0;
let showOnlyBookmarks = false;

// Форматирование текста: синим только немецкие слова, русский жирный — графитовый
function formatInline(str) {
  return str
    .replace(/^#+\s*/, '')
    .replace(/\*\*(.+?)\*\*/g, (_, content) => {
      const hasLatin = /[a-zA-ZäöüÄÖÜß]/.test(content);
      const hasCyrillic = /[а-яА-ЯёЁ]/.test(content);

      if (hasLatin && !hasCyrillic) {
        if (/^der\s/i.test(content)) return `<span class="de-term">${content.replace(/^(der)\b/i, '<span class="hl-der">$1</span>')}</span>`;
        if (/^die\s/i.test(content)) return `<span class="de-term">${content.replace(/^(die)\b/i, '<span class="hl-die">$1</span>')}</span>`;
        if (/^das\s/i.test(content)) return `<span class="de-term">${content.replace(/^(das)\b/i, '<span class="hl-das">$1</span>')}</span>`;
        if (/^(ein|eine|einen|einem|einer|eines)\s/i.test(content)) return `<span class="de-term">${content.replace(/^(ein[a-z]*)\b/i, '<span class="hl-amb">$1</span>')}</strong>`;
        return `<span class="de-term">${content}</span>`;
      }
      return `<strong class="ru-bold">${content}</strong>`;
    })
    .replace(/\*([^*]+)\*/g, '$1');
}

// Парсер содержимого внутри одного правила
function renderRuleContent(lines) {
  let mainHtml = '';
  let sidenotes = [];
  let inList = false;
  let inTable = false;
  let tableRows = [];
  let exampleRows = [];

  const flushExamples = () => {
    if (exampleRows.length === 0) return;
    mainHtml += '<div class="examples-card">';
    exampleRows.forEach(pair => {
      mainHtml += `<div class="ex-row"><span class="ex-de">${formatInline(pair.de)}</span><span class="ex-ru">${formatInline(pair.ru)}</span></div>`;
    });
    mainHtml += '</div>';
    exampleRows = [];
  };

  const flushTable = () => {
    if (!inTable || tableRows.length === 0) return;
    mainHtml += '<div class="table-container"><table>';
    tableRows.forEach((row, idx) => {
      if (/^\|?[\s\-:|]+\|?$/.test(row)) return;
      const cells = row.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const tag = idx === 0 ? 'th' : 'td';
      mainHtml += '<tr>' + cells.map(c => `<${tag}>${formatInline(c)}</${tag}>`).join('') + '</tr>';
    });
    mainHtml += '</table></div>';
    tableRows = [];
    inTable = false;
  };

  const flushList = () => {
    if (inList) { mainHtml += '</ul>'; inList = false; }
  };

  for (let rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^[-*_]{3,}$/.test(line)) {
      flushExamples(); flushTable(); flushList();
      continue;
    }

    // Таблицы
    if (line.startsWith('|') && line.endsWith('|')) {
      flushExamples(); flushList();
      inTable = true;
      tableRows.push(line);
      continue;
    } else {
      flushTable();
    }

    // Сноски на поля (строки с >)
    if (line.startsWith('>')) {
      flushExamples(); flushList();
      const noteText = line.replace(/^>\s*/, '').replace(/\*\*/g, '');
      const colonIdx = noteText.indexOf(':');
      if (colonIdx !== -1 && colonIdx < 35) {
        const title = noteText.slice(0, colonIdx).replace(/^[^\wА-Яа-яЁё]+/, '').trim();
        const body = noteText.slice(colonIdx + 1).trim();
        sidenotes.push({ title, body });
      } else {
        sidenotes.push({ title: 'Примечание', body: noteText });
      }
      continue;
    }

    // Плашки исключений (Но: / Примечание:)
    if (/^(Но:|Примечание:|Важно:)/i.test(line.replace(/\*\*/g, ''))) {
      flushExamples(); flushList();
      mainHtml += `<div class="exception-box">${formatInline(line)}</div>`;
      continue;
    }

    // Карточки двуязычных примеров (строки вида: **Der Mann liest.** — Мужчина читает.)
    const exMatch = line.match(/^(?:[-*•]\s+)?\*\*([a-zA-ZäöüÄÖÜß][^—–-]+)\*\*\s*[—–-]\s*([а-яА-ЯёЁ].+)$/);
    if (exMatch) {
      flushList();
      exampleRows.push({ de: `**${exMatch[1].trim()}**`, ru: exMatch[2].trim() });
      continue;
    } else {
      flushExamples();
    }

    // Обычные списки
    if (/^[-*•]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      if (!inList) { mainHtml += '<ul>'; inList = true; }
      const itemText = line.replace(/^([-*•]|\d+\.)\s+/, '');
      mainHtml += `<li>${formatInline(itemText)}</li>`;
      continue;
    } else {
      flushList();
    }

    mainHtml += `<p>${formatInline(line)}</p>`;
  }

  flushExamples();
  flushTable();
  flushList();

  return { mainHtml, sidenotes };
}

// Разбиение загруженных .md файлов на отдельные тематические листы
function parseMarkdownFilesToSheets(filesData) {
  sheets = [];
  let currentSheet = null;
  let currentRule = null;

  const finalizeRule = () => {
    if (currentRule && currentSheet) {
      currentSheet.rules.push(currentRule);
      currentRule = null;
    }
  };

  const finalizeSheet = () => {
    finalizeRule();
    if (currentSheet && (currentSheet.rules.length > 0 || currentSheet.lead.length > 0)) {
      sheets.push(currentSheet);
    }
  };

  filesData.forEach(file => {
    const clean = file.raw.replace(/^```[a-z]*\s*\n/i, '').replace(/\n```\s*$/i, '');
    const lines = clean.split('\n');

    for (let rawLine of lines) {
      const line = rawLine.trim();

      // Крупный заголовок листа (# или ## с двухуровневым кодом вроде ## 1.1. Артикль или ## 1.1.3(1))
      const h1Match = line.match(/^#\s+(.+)$/);
      const majorH2Match = line.match(/^##\s+(\d+\.\d+(?:\(\d+\))?\.?\s+.+)$/);

      if (h1Match || majorH2Match) {
        const titleRaw = (h1Match ? h1Match[1] : majorH2Match[1]).replace(/\*\*/g, '').trim();
        // Пропускаем общую шапку "ЧАСТЬ I. МОРФОЛОГИЯ" как отдельный лист, запоминаем её как метку
        if (/^ЧАСТЬ\s+/i.test(titleRaw)) continue;

        finalizeSheet();
        const codeMatch = titleRaw.match(/^(\d+(?:\.\d+)*(?:\(\d+\))?)/);
        const code = codeMatch ? codeMatch[1] : `${sheets.length + 1}`;
        currentSheet = {
          id: `sheet-${code.replace(/[^\w]/g, '-')}-${sheets.length}`,
          code: code,
          title: titleRaw,
          meta: `Часть I · Раздел ${code}`,
          lead: [],
          rules: []
        };
        continue;
      }

      // Подзаголовок правила внутри листа (## или ###)
      const subMatch = line.match(/^#{2,3}\s+(.+)$/);
      if (subMatch) {
        if (!currentSheet) {
          currentSheet = { id: `sheet-${sheets.length}`, code: '1', title: 'Грамматический свод', meta: 'Часть I', lead: [], rules: [] };
        }
        finalizeRule();
        const subTitle = subMatch[1].replace(/\*\*/g, '').trim();
        const subCodeMatch = subTitle.match(/^(\d+(?:\.\d+)*(?:–\d+)?)/);
        currentRule = {
          id: `r-${sheets.length}-${currentSheet.rules.length + 1}`,
          code: subCodeMatch ? subCodeMatch[1] : `${currentSheet.rules.length + 1}`,
          title: subTitle,
          lines: []
        };
        continue;
      }

      if (!currentSheet) {
        currentSheet = { id: `sheet-${sheets.length}`, code: '1.1', title: 'Артикль (der Artikel)', meta: 'Часть I · Раздел 1.1', lead: [], rules: [] };
      }

      if (currentRule) {
        currentRule.lines.push(rawLine);
      } else if (line) {
        currentSheet.lead.push(line.replace(/\*\*/g, ''));
      }
    }
  });

  finalizeSheet();
}

// Загрузка файлов
async function initApp() {
  const metaEl = document.getElementById('page-meta');
  try {
    const requests = AVAILABLE_PARTS.map(async (num) => {
      const res = await fetch(`./texts/${num}.md?v=${Date.now()}`);
      if (!res.ok) throw new Error(`Файл texts/${num}.md не найден`);
      return { num, raw: await res.text() };
    });

    const filesData = await Promise.all(requests);
    parseMarkdownFilesToSheets(filesData);

    renderFullTOC();
    renderSheet(0);
    handleHashOnLoad();
  } catch (err) {
    metaEl.textContent = `Ошибка: ${err.message}`;
  }
}

// Отрисовка полного дерева оглавления слева
function renderFullTOC() {
  const tree = document.getElementById('toc-tree');
  tree.innerHTML = '';

  const checkHasBookmark = (node) => {
    const direct = bookmarks.some(b => b.startsWith(`bm-${node.code}-`) || b === `bm-${node.code}`);
    if (direct) return true;
    return node.children ? node.children.some(checkHasBookmark) : false;
  };

  const buildNode = (node, isChapter = false) => {
    const hasChild = node.children && node.children.length > 0;
    const hasBm = checkHasBookmark(node);
    const directBm = bookmarks.some(b => b.startsWith(`bm-${node.code}-`));

    if (showOnlyBookmarks && !hasBm) return null;

    // Ищем, загружен ли лист с таким кодом
    const matchingSheetIdx = sheets.findIndex(s => s.code === node.code || s.title.startsWith(node.code + '.'));
    const isLoaded = matchingSheetIdx !== -1 || (hasChild && node.children.some(c => sheets.some(s => s.code.startsWith(c.code))));

    const wrapper = document.createElement('div');
    wrapper.className = `toc-node ${isChapter && node.code === '1' ? 'open' : ''} ${node.code === '1.1' ? 'open' : ''} ${hasBm ? 'has-bm' : ''}`;

    const row = document.createElement('div');
    row.className = `toc-row ${isChapter ? 'is-chapter' : ''} ${directBm ? 'direct-bm' : ''} ${!isLoaded ? 'pending' : ''}`;
    if (matchingSheetIdx !== -1 && matchingSheetIdx === currentSheetIdx) row.classList.add('active');

    row.innerHTML = `
      <span><span class="bm-flag">⚑</span>${node.title}</span>
      ${hasChild ? '<span class="toc-caret">▸</span>' : ''}
    `;

    row.onclick = () => {
      if (hasChild) wrapper.classList.toggle('open');
      if (matchingSheetIdx !== -1) {
        renderSheet(matchingSheetIdx);
        closeMobileMenu();
      } else if (!hasChild) {
        showPendingSheet(node.title, node.code);
        closeMobileMenu();
      }
    };

    wrapper.appendChild(row);

    if (hasChild) {
      const childBox = document.createElement('div');
      childBox.className = 'toc-children';
      node.children.forEach(ch => {
        const chEl = buildNode(ch, false);
        if (chEl) childBox.appendChild(chEl);
      });
      wrapper.appendChild(childBox);
    }

    return wrapper;
  };

  FULL_TOC_SCHEMA.forEach(group => {
    const partHead = document.createElement('div');
    partHead.className = 'toc-part-title';
    partHead.textContent = group.part;
    tree.appendChild(partHead);

    group.chapters.forEach(ch => {
      const el = buildNode(ch, true);
      if (el) tree.appendChild(el);
    });
  });

  document.getElementById('bookmark-count').textContent = bookmarks.length;
}

// Заглушка для глав, которые ещё в процессе загрузки в папку texts/
function showPendingSheet(title, code) {
  document.getElementById('page-meta').textContent = `Раздел ${code} · Ожидает загрузки текста`;
  document.getElementById('content-area').innerHTML = `
    <div class="sheet-header">
      <h1>${title}</h1>
      <p class="sheet-lead">Этот раздел ещё не добавлен в папку <code>texts/</code>. Как только ты загрузишь соответствующий .md файл в репозиторий, конспект появится здесь автоматически.</p>
    </div>
  `;
  document.getElementById('prev-page').textContent = '';
  document.getElementById('next-page').textContent = '';
}

// Отрисовка активного листа конспекта
function renderSheet(idx) {
  if (!sheets[idx]) return;
  currentSheetIdx = idx;
  const sheet = sheets[idx];

  document.getElementById('page-meta').textContent = sheet.meta;
  const area = document.getElementById('content-area');

  let html = `
    <div class="sheet-header">
      <h1>${sheet.title}</h1>
      ${sheet.lead.length ? `<p class="sheet-lead">${sheet.lead.join(' ')}</p>` : ''}
    </div>
  `;

  sheet.rules.forEach((rule, rIdx) => {
    const bmKey = `bm-${sheet.code}-${rIdx}`;
    const isBm = bookmarks.includes(bmKey);
    const { mainHtml, sidenotes } = renderRuleContent(rule.lines);

    const sidenotesHtml = sidenotes.map(sn => {
      const isQuiz = /самопроверка|ответ/i.test(sn.title + sn.body);
      return `
        <div class="sidenote">
          <span class="sidenote-title">${sn.title}</span>
          <div class="${isQuiz ? 'spoiler-answer' : ''}">${formatInline(sn.body)}</div>
        </div>
      `;
    }).join('');

    html += `
      <section class="rule-block" id="${rule.id}">
        <div class="rule-main">
          <h2>
            <button class="bm-toggle ${isBm ? 'active' : ''}" data-bm="${bmKey}" title="В закладки">⚑</button>
            <span class="rule-num" data-hash="#${rule.id}" title="Скопировать ссылку">${rule.code}.</span>
            <span>${rule.title.replace(/^\d+(?:\.\d+)*(?:–\d+)?\.?\s*/, '')}</span>
          </h2>
          ${mainHtml}
        </div>
        <aside class="rule-aside">
          ${sidenotesHtml}
          ${renderUserNoteSlot(bmKey)}
        </aside>
      </section>
    `;
  });

  area.innerHTML = html;

  // Нижние кнопки навигации: ← Назад ... Далее →
  const prevBtn = document.getElementById('prev-page');
  const nextBtn = document.getElementById('next-page');
  prevBtn.textContent = idx > 0 ? `← Назад: ${sheets[idx - 1].title}` : '';
  nextBtn.textContent = idx < sheets.length - 1 ? `Далее: ${sheets[idx + 1].title} →` : '';

  history.replaceState(null, '', `#${sheet.id}`);
  renderFullTOC();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderUserNoteSlot(noteId) {
  const saved = userNotes[noteId] || '';
  if (saved) {
    return `
      <div class="user-note-slot" data-note-id="${noteId}">
        <span class="sidenote-title" style="color:#D97706">Личная заметка</span>
        <div style="margin-bottom:6px;white-space:pre-wrap;">${saved}</div>
        <button class="add-note-btn edit-note-trigger">✎ Изменить</button>
      </div>`;
  }
  return `
    <div class="user-note-slot" data-note-id="${noteId}">
      <button class="add-note-btn edit-note-trigger">+ Добавить заметку</button>
    </div>`;
}

// Интерактив на листе
document.getElementById('content-area').addEventListener('click', e => {
  if (e.target.classList.contains('bm-toggle')) {
    const key = e.target.dataset.bm;
    if (bookmarks.includes(key)) bookmarks = bookmarks.filter(b => b !== key);
    else bookmarks.push(key);
    storage.set('tagil_bookmarks', bookmarks);
    e.target.classList.toggle('active');
    renderFullTOC();
  }

  if (e.target.classList.contains('spoiler-answer')) {
    e.target.classList.toggle('open');
  }

  if (e.target.classList.contains('rule-num')) {
    const hash = e.target.dataset.hash;
    history.replaceState(null, '', hash);
    navigator.clipboard?.writeText(window.location.href);
    const orig = e.target.textContent;
    e.target.textContent = '✓';
    setTimeout(() => e.target.textContent = orig, 900);
  }

  if (document.body.classList.contains('quiz-mode')) {
    if (e.target.matches('.hl-der, .hl-die, .hl-das, .hl-amb')) {
      e.target.classList.toggle('revealed');
    }
  }

  if (e.target.classList.contains('edit-note-trigger')) {
    const slot = e.target.closest('.user-note-slot');
    const id = slot.dataset.noteId;
    const current = userNotes[id] || '';
    slot.innerHTML = `
      <textarea class="note-textarea" placeholder="Свой пример или ассоциация...">${current}</textarea>
      <div class="note-actions">
        <button class="note-save-btn">Сохранить</button>
        <button class="note-del-btn">Удалить</button>
      </div>`;
  }

  if (e.target.classList.contains('note-save-btn')) {
    const slot = e.target.closest('.user-note-slot');
    const id = slot.dataset.noteId;
    const val = slot.querySelector('.note-textarea').value.trim();
    if (val) userNotes[id] = val;
    else delete userNotes[id];
    storage.set('tagil_notes', userNotes);
    slot.outerHTML = renderUserNoteSlot(id);
  }

  if (e.target.classList.contains('note-del-btn')) {
    const slot = e.target.closest('.user-note-slot');
    const id = slot.dataset.noteId;
    delete userNotes[id];
    storage.set('tagil_notes', userNotes);
    slot.outerHTML = renderUserNoteSlot(id);
  }
});

// Живой поиск
const searchInput = document.getElementById('search-input');
const clearSearch = document.getElementById('clear-search');

searchInput.addEventListener('input', () => {
  const q = searchInput.value.trim().toLowerCase();
  clearSearch.style.display = q ? 'block' : 'none';
  if (!q) { renderSheet(currentSheetIdx); return; }

  const foundIdx = sheets.findIndex(s =>
    s.title.toLowerCase().includes(q) ||
    s.rules.some(r => r.title.toLowerCase().includes(q) || r.lines.join(' ').toLowerCase().includes(q))
  );
  if (foundIdx !== -1 && foundIdx !== currentSheetIdx) renderSheet(foundIdx);

  const area = document.getElementById('content-area');
  area.querySelectorAll('.rule-main p, .rule-main li, .rule-main td, .ex-row span').forEach(el => {
    const text = el.innerHTML.replace(/<\/?mark>/g, '');
    if (el.innerText.toLowerCase().includes(q)) {
      const regex = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
      el.innerHTML = text.replace(regex, '<mark>$1</mark>');
    } else {
      el.innerHTML = text;
    }
  });
});

clearSearch.onclick = () => {
  searchInput.value = '';
  clearSearch.style.display = 'none';
  renderSheet(currentSheetIdx);
};

document.getElementById('filter-bookmarks').onclick = function() {
  showOnlyBookmarks = !showOnlyBookmarks;
  this.classList.toggle('active', showOnlyBookmarks);
  renderFullTOC();
};

document.getElementById('toggle-quiz').onclick = function() {
  document.body.classList.toggle('quiz-mode');
  this.classList.toggle('active');
};

document.getElementById('export-data').onclick = () => {
  const blob = new Blob([JSON.stringify({ bookmarks, userNotes }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'grammatik_notes.json';
  a.click();
};

document.getElementById('import-data').onchange = e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (parsed.bookmarks) bookmarks = parsed.bookmarks;
      if (parsed.userNotes) userNotes = parsed.userNotes;
      storage.set('tagil_bookmarks', bookmarks);
      storage.set('tagil_notes', userNotes);
      renderSheet(currentSheetIdx);
    } catch (err) { alert('Неверный формат файла'); }
  };
  reader.readAsText(file);
};

document.getElementById('prev-page').onclick = () => { if (currentSheetIdx > 0) renderSheet(currentSheetIdx - 1); };
document.getElementById('next-page').onclick = () => { if (currentSheetIdx < sheets.length - 1) renderSheet(currentSheetIdx + 1); };

document.addEventListener('keydown', e => {
  if (e.altKey && e.key === 'ArrowRight' && currentSheetIdx < sheets.length - 1) renderSheet(currentSheetIdx + 1);
  if (e.altKey && e.key === 'ArrowLeft' && currentSheetIdx > 0) renderSheet(currentSheetIdx - 1);
});

const scrollBtn = document.getElementById('scroll-top');
window.onscroll = () => { scrollBtn.style.display = window.scrollY > 400 ? 'block' : 'none'; };
scrollBtn.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });

function closeMobileMenu() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-overlay').classList.remove('open');
}
document.getElementById('menu-toggle').onclick = () => {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebar-overlay').classList.add('open');
};
document.getElementById('close-sidebar').onclick = closeMobileMenu;
document.getElementById('sidebar-overlay').onclick = closeMobileMenu;

function handleHashOnLoad() {
  const hash = window.location.hash.replace('#', '');
  if (!hash) return;
  const sIdx = sheets.findIndex(s => s.id === hash || s.rules.some(r => r.id === hash));
  if (sIdx !== -1) {
    renderSheet(sIdx);
    setTimeout(() => document.getElementById(hash)?.scrollIntoView(), 100);
  }
}

initApp();
