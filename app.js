// СПИСОК ГОТОВЫХ ФАЙЛОВ В ПАПКЕ texts/
const AVAILABLE_PARTS = [1, 2];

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
let pages = []; // Каждая подтема (1.1.1, 1.1.2 и т.д.) — отдельная страница
let currentPageIdx = 0;
let showOnlyBookmarks = false;

// Очистка и форматирование строки (синим только латиница/немецкий, русский жирный — графитовый)
function formatInline(str) {
  let cleaned = str
    .replace(/^#+\s*/, '')
    .replace(/\*\*(.+?)\*\*/g, (_, content) => {
      const hasLatin = /[a-zA-ZäöüÄÖÜß]/.test(content);
      const hasCyrillic = /[а-яА-ЯёЁ]/.test(content);

      // Если внутри только немецкий (или начинается с немецкого слова) — красим в синий и подсвечиваем артикли
      if (hasLatin && !hasCyrillic) {
        if (/^der\s/i.test(content)) return `<span class="de-term">${content.replace(/^(der)\b/i, '<span class="hl-der">$1</span>')}</span>`;
        if (/^die\s/i.test(content)) return `<span class="de-term">${content.replace(/^(die)\b/i, '<span class="hl-die">$1</span>')}</span>`;
        if (/^das\s/i.test(content)) return `<span class="de-term">${content.replace(/^(das)\b/i, '<span class="hl-das">$1</span>')}</span>`;
        if (/^(ein|eine|einen|einem|einer|eines)\s/i.test(content)) return `<span class="de-term">${content.replace(/^(ein[a-z]*)\b/i, '<span class="hl-amb">$1</span>')}</span>`;
        return `<span class="de-term">${content}</span>`;
      }
      // Если смешанный или русский — делаем аккуратный тёмный жирный без ряби
      return `<strong class="ru-bold">${content}</strong>`;
    })
    .replace(/\*([^*]+)\*/g, '$1');

  return cleaned;
}

// Перевод блока Markdown в чистый HTML
function renderMarkdownBody(mdLines) {
  let html = '';
  let inList = false;
  let inTable = false;
  let tableRows = [];

  const flushTable = () => {
    if (!inTable || tableRows.length === 0) return;
    html += '<div class="table-container"><table>';
    tableRows.forEach((row, idx) => {
      if (/^\|?[\s\-:|]+\|?$/.test(row)) return;
      const cells = row.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const tag = idx === 0 ? 'th' : 'td';
      html += '<tr>' + cells.map(c => `<${tag}>${formatInline(c)}</${tag}>`).join('') + '</tr>';
    });
    html += '</table></div>';
    tableRows = [];
    inTable = false;
  };

  const flushList = () => {
    if (inList) { html += '</ul>'; inList = false; }
  };

  for (let rawLine of mdLines) {
    const line = rawLine.trim();

    if (!line || /^[-*_]{3,}$/.test(line)) {
      flushTable();
      flushList();
      continue;
    }

    if (line.startsWith('|') && line.endsWith('|')) {
      flushList();
      inTable = true;
      tableRows.push(line);
      continue;
    } else {
      flushTable();
    }

    if (line.startsWith('### ')) {
      flushList();
      html += `<h3>${formatInline(line.slice(4))}</h3>`;
    } else if (line.startsWith('>')) {
      flushList();
      const content = line.replace(/^>\s*/, '');
      const isMain = content.includes('Главное правило');
      html += `<div class="exception-box ${isMain ? 'main-rule' : ''}">${formatInline(content)}</div>`;
    } else if (/^[-*•]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      if (!inList) { html += '<ul>'; inList = true; }
      const itemText = line.replace(/^([-*•]|\d+\.)\s+/, '');
      html += `<li>${formatInline(itemText)}</li>`;
    } else {
      flushList();
      html += `<p>${formatInline(line)}</p>`;
    }
  }

  flushTable();
  flushList();
  return html;
}

// Нарезка всех файлов на отдельные страницы-листы по заголовкам ## и ### (1.1.1, 1.1.2...)
function parseAllIntoPages(filesData) {
  pages = [];
  let currentPart = 'Часть I. Морфология';
  let currentChapter = '1. Имя существительное';
  let currentSection = '';

  let activePage = null;

  const pushActivePage = () => {
    if (activePage && activePage.lines.some(l => l.trim() !== '')) {
      pages.push(activePage);
    }
  };

  filesData.forEach(file => {
    let clean = file.raw.replace(/^```[a-z]*\s*\n/i, '').replace(/\n```\s*$/i, '');
    const lines = clean.split('\n');

    for (let rawLine of lines) {
      const line = rawLine.trim();

      // Определяем глобальную часть (# ЧАСТЬ I...)
      if (line.startsWith('# ') && /ЧАСТЬ/i.test(line)) {
        currentPart = line.replace(/^#\s+/, '').trim();
        continue;
      }

      // Проверяем заголовки ## или ### с нумерацией (например: ## 1. Имя существительное, ## 1.1. Артикль, ### 1.1.1. Функция)
      const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const title = headingMatch[2].replace(/\*\*/g, '').trim();

        // Определяем уровень вложенности по цифрам в начале заголовка
        const numMatch = title.match(/^(\d+(?:\.\d+)*)/);
        const depth = numMatch ? numMatch[1].split('.').length : level;

        if (depth === 1 && level <= 2) {
          currentChapter = title;
          currentSection = '';
        } else if (depth === 2) {
          currentSection = title;
        }

        // Каждый заголовок уровня 2 и ниже (1.1, 1.1.1, 1.1.2) открывает новый лист конспекта
        if (depth >= 2 || level >= 2) {
          pushActivePage();
          const slug = numMatch ? `sec-${numMatch[1].replace(/\./g, '-')}` : `page-${pages.length + 1}`;
          activePage = {
            id: slug,
            part: currentPart,
            chapter: currentChapter,
            section: depth >= 3 ? currentSection : '',
            title: title,
            numCode: numMatch ? numMatch[1] : `${pages.length + 1}`,
            lines: []
          };
          continue;
        }
      }

      if (!activePage) {
        activePage = {
          id: `page-${pages.length + 1}`,
          part: currentPart,
          chapter: currentChapter,
          section: '',
          title: currentChapter,
          numCode: '1',
          lines: []
        };
      }
      activePage.lines.push(rawLine);
    }
  });

  pushActivePage();
}

// Загрузка файлов
async function initApp() {
  const statusEl = document.getElementById('status-banner');
  try {
    const requests = AVAILABLE_PARTS.map(async (num) => {
      const res = await fetch(`./texts/${num}.md?v=${Date.now()}`);
      if (!res.ok) throw new Error(`Файл texts/${num}.md не найден`);
      return { num, raw: await res.text() };
    });

    const filesData = await Promise.all(requests);
    parseAllIntoPages(filesData);

    buildNestedTOC();
    renderPage(0);
    handleHashOnLoad();
  } catch (err) {
    statusEl.textContent = `Ошибка загрузки: ${err.message}`;
  }
}

// Построение многоуровневого дерева папок (Часть -> 1. Глава -> 1.1. Раздел -> 1.1.1. Лист)
function buildNestedTOC() {
  const tree = document.getElementById('toc-tree');
  tree.innerHTML = '';

  // Группируем страницы в иерархию
  const hierarchy = {};
  pages.forEach((p, idx) => {
    const isBm = bookmarks.includes(p.id);
    if (showOnlyBookmarks && !isBm) return;

    if (!hierarchy[p.part]) hierarchy[p.part] = {};
    if (!hierarchy[p.part][p.chapter]) hierarchy[p.part][p.chapter] = { leaves: [], sections: {} };

    if (p.section && p.section !== p.title) {
      if (!hierarchy[p.part][p.chapter].sections[p.section]) {
        hierarchy[p.part][p.chapter].sections[p.section] = [];
      }
      hierarchy[p.part][p.chapter].sections[p.section].push({ page: p, idx, isBm });
    } else {
      hierarchy[p.part][p.chapter].leaves.push({ page: p, idx, isBm });
    }
  });

  Object.entries(hierarchy).forEach(([partName, chapters]) => {
    const partLabel = document.createElement('div');
    partLabel.className = 'toc-part-label';
    partLabel.textContent = partName;
    tree.appendChild(partLabel);

    Object.entries(chapters).forEach(([chapName, chapData]) => {
      const chapFolder = document.createElement('div');
      chapFolder.className = 'toc-folder open';

      let chapHasBm = false;
      const chapChildren = document.createElement('div');
      chapChildren.className = 'toc-sub-children';

      // Прямые листы главы
      chapData.leaves.forEach(item => {
        if (item.isBm) chapHasBm = true;
        chapChildren.appendChild(createLeafEl(item));
      });

      // Подпапки (например, 1.1. Артикль)
      Object.entries(chapData.sections).forEach(([secName, secLeaves]) => {
        const secFolder = document.createElement('div');
        secFolder.className = 'toc-folder open';
        let secHasBm = false;

        const secChildren = document.createElement('div');
        secChildren.className = 'toc-sub-children';

        secLeaves.forEach(item => {
          if (item.isBm) { secHasBm = true; chapHasBm = true; }
          secChildren.appendChild(createLeafEl(item));
        });

        if (secHasBm) secFolder.classList.add('has-bm');

        const secHeader = document.createElement('div');
        secHeader.className = 'toc-folder-header';
        secHeader.innerHTML = `<span><span class="bm-badge">⚑ </span>${secName}</span><span class="toc-arrow">▶</span>`;
        secHeader.onclick = () => secFolder.classList.toggle('open');

        secFolder.appendChild(secHeader);
        secFolder.appendChild(secChildren);
        chapChildren.appendChild(secFolder);
      });

      if (chapHasBm) chapFolder.classList.add('has-bm');

      const chapHeader = document.createElement('div');
      chapHeader.className = 'toc-folder-header';
      chapHeader.innerHTML = `<span><span class="bm-badge">⚑ </span>${chapName}</span><span class="toc-arrow">▶</span>`;
      chapHeader.onclick = () => chapFolder.classList.toggle('open');

      chapFolder.appendChild(chapHeader);
      chapFolder.appendChild(chapChildren);
      tree.appendChild(chapFolder);
    });
  });

  document.getElementById('bookmark-count').textContent = bookmarks.length;
}

function createLeafEl(item) {
  const link = document.createElement('a');
  link.className = `toc-leaf ${item.idx === currentPageIdx ? 'active' : ''} ${item.isBm ? 'has-bm' : ''}`;
  link.innerHTML = `<span class="bm-badge">⚑</span><span>${item.page.title}</span>`;
  link.onclick = (e) => {
    e.preventDefault();
    renderPage(item.idx);
    closeMobileMenu();
  };
  return link;
}

// Отрисовка одного листа конспекта
function renderPage(idx) {
  if (!pages[idx]) return;
  currentPageIdx = idx;
  const page = pages[idx];

  // Хлебные крошки сверху
  const pathParts = [page.part, page.chapter, page.section].filter(Boolean);
  document.getElementById('status-banner').textContent = pathParts.join('  /  ');

  const isBm = bookmarks.includes(page.id);
  const bodyHtml = renderMarkdownBody(page.lines);

  const area = document.getElementById('content-area');
  area.innerHTML = `
    <div class="page-title-bar">
      <button class="bm-toggle ${isBm ? 'active' : ''}" data-id="${page.id}" title="В закладки">⚑</button>
      <span class="rule-num" data-hash="#${page.id}" title="Скопировать ссылку">#${page.numCode}</span>
      <h1>${page.title}</h1>
    </div>
    <div class="rule-block">
      <div class="rule-main">${bodyHtml}</div>
      <aside class="rule-aside">
        ${renderUserNoteSlot(page.id)}
      </aside>
    </div>
  `;

  // Обновляем кнопки перехода снизу
  const prevBtn = document.getElementById('prev-part');
  const nextBtn = document.getElementById('next-part');
  prevBtn.disabled = idx === 0;
  nextBtn.disabled = idx === pages.length - 1;
  prevBtn.textContent = idx > 0 ? `← ${pages[idx - 1].numCode}` : '← Назад';
  nextBtn.textContent = idx < pages.length - 1 ? `${pages[idx + 1].numCode} →` : 'Вперёд →';
  document.getElementById('part-indicator').textContent = `Лист ${idx + 1} из ${pages.length}`;

  history.replaceState(null, '', `#${page.id}`);
  buildNestedTOC();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderUserNoteSlot(ruleId) {
  const saved = userNotes[ruleId] || '';
  if (saved) {
    return `
      <div class="user-note-slot" data-note-id="${ruleId}">
        <span class="sidenote-title" style="color:#D97706">Личная заметка</span>
        <div class="note-text" style="margin-bottom:6px;white-space:pre-wrap;">${saved}</div>
        <button class="add-note-btn edit-note-trigger">✎ Изменить</button>
      </div>`;
  }
  return `
    <div class="user-note-slot" data-note-id="${ruleId}">
      <button class="add-note-btn edit-note-trigger">+ Добавить заметку</button>
    </div>`;
}

// Клики внутри контента
document.getElementById('content-area').addEventListener('click', e => {
  if (e.target.classList.contains('bm-toggle')) {
    const id = e.target.dataset.id;
    if (bookmarks.includes(id)) bookmarks = bookmarks.filter(b => b !== id);
    else bookmarks.push(id);
    storage.set('tagil_bookmarks', bookmarks);
    e.target.classList.toggle('active');
    buildNestedTOC();
  }

  if (e.target.classList.contains('rule-num')) {
    navigator.clipboard?.writeText(window.location.href);
    const orig = e.target.textContent;
    e.target.textContent = 'Скопировано!';
    setTimeout(() => e.target.textContent = orig, 1000);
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
      <textarea class="note-textarea" placeholder="Ваш пример или ассоциация...">${current}</textarea>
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

// Живой поиск по всем листам
const searchInput = document.getElementById('search-input');
const clearSearch = document.getElementById('clear-search');

searchInput.addEventListener('input', () => {
  const q = searchInput.value.trim().toLowerCase();
  clearSearch.style.display = q ? 'block' : 'none';

  if (!q) {
    renderPage(currentPageIdx);
    return;
  }

  const foundIdx = pages.findIndex(p =>
    p.title.toLowerCase().includes(q) || p.lines.join(' ').toLowerCase().includes(q)
  );
  if (foundIdx !== -1 && foundIdx !== currentPageIdx) {
    renderPage(foundIdx);
  }

  const area = document.getElementById('content-area');
  area.querySelectorAll('.rule-main p, .rule-main li, .rule-main td, .page-title-bar h1').forEach(el => {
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
  renderPage(currentPageIdx);
};

document.getElementById('filter-bookmarks').onclick = function() {
  showOnlyBookmarks = !showOnlyBookmarks;
  this.classList.toggle('active', showOnlyBookmarks);
  buildNestedTOC();
};

document.getElementById('toggle-quiz').onclick = function() {
  document.body.classList.toggle('quiz-mode');
  this.classList.toggle('active');
};

document.getElementById('prev-part').onclick = () => renderPage(currentPageIdx - 1);
document.getElementById('next-part').onclick = () => renderPage(currentPageIdx + 1);

document.addEventListener('keydown', e => {
  if (e.altKey && e.key === 'ArrowRight' && currentPageIdx < pages.length - 1) renderPage(currentPageIdx + 1);
  if (e.altKey && e.key === 'ArrowLeft' && currentPageIdx > 0) renderPage(currentPageIdx - 1);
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
document.getElementById('sidebar-overlay').onclick = closeMobileMenu;

function handleHashOnLoad() {
  const hash = window.location.hash.replace('#', '');
  if (hash) {
    const idx = pages.findIndex(p => p.id === hash);
    if (idx !== -1) renderPage(idx);
  }
}

initApp();
