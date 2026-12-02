// Автоматическое сохранение в память браузера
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
let loadedParts = [];
let currentPartIdx = 0;
let showOnlyBookmarks = false;

// Встроенный надёжный парсер Markdown -> HTML
function parseMarkdownToHtml(mdText) {
  let clean = mdText.replace(/^```[a-z]*\s*\n/i, '').replace(/\n```\s*$/i, '');
  const lines = clean.split('\n');
  let html = '';
  let inList = false;
  let inTable = false;
  let tableRows = [];

  const formatInline = (str) => {
    return str
      .replace(/\*\*(.+?)\*\*/g, (_, content) => {
        if (/^der\s/i.test(content)) return `<strong class="de-term">${content.replace(/^(der)\b/i, '<span class="hl-der">$1</span>')}</strong>`;
        if (/^die\s/i.test(content)) return `<strong class="de-term">${content.replace(/^(die)\b/i, '<span class="hl-die">$1</span>')}</strong>`;
        if (/^das\s/i.test(content)) return `<strong class="de-term">${content.replace(/^(das)\b/i, '<span class="hl-das">$1</span>')}</strong>`;
        if (/^(ein|eine|einen|einem|einer|eines)\s/i.test(content)) return `<strong class="de-term">${content.replace(/^(ein[a-z]*)\b/i, '<span class="hl-amb">$1</span>')}</strong>`;
        return `<strong class="de-term">${content}</strong>`;
      })
      .replace(/\*([^*]+)\*/g, '$1');
  };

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

  for (let rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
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
    } else if (line.startsWith('## ')) {
      flushList();
      html += `<h2>${formatInline(line.slice(3))}</h2>`;
    } else if (line.startsWith('# ')) {
      flushList();
      html += `<h1>${formatInline(line.slice(2))}</h1>`;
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

// Загрузка всех файлов texts/1.md, 2.md, 3.md...
async function loadAllMarkdownFiles() {
  const statusEl = document.getElementById('status-banner');
  let num = 1;
  while (num <= 30) {
    try {
      const res = await fetch(`texts/${num}.md`);
      if (!res.ok) break;
      const md = await res.text();
      loadedParts.push({ num, raw: md });
      num++;
    } catch (e) { break; }
  }

  if (loadedParts.length === 0) {
    statusEl.textContent = 'Файлы конспекта не найдены в папке texts/ (проверьте наличие texts/1.md).';
    return;
  }

  statusEl.textContent = `Загружено разделов из конспекта: ${loadedParts.length}`;
  buildTOC();
  renderPart(0);
  handleHashOnLoad();
}

// Сборка двухколоночной сетки со сносками и заметками
function buildRuleBlocks(rawHtml, partNum) {
  const temp = document.createElement('div');
  temp.innerHTML = rawHtml;

  const container = document.createElement('div');
  let currentBlock = null;
  let ruleCounter = 0;

  const createBlock = (titleHtml) => {
    ruleCounter++;
    const ruleId = `p${partNum}-r${ruleCounter}`;
    const section = document.createElement('section');
    section.className = 'rule-block';
    section.id = ruleId;

    const mainCol = document.createElement('div');
    mainCol.className = 'rule-main';

    const heading = document.createElement('h2');
    const isBm = bookmarks.includes(ruleId);
    heading.innerHTML = `
      <button class="bm-toggle ${isBm ? 'active' : ''}" data-id="${ruleId}" title="В закладки">⚑</button>
      <span class="rule-num" data-hash="#${ruleId}" title="Скопировать ссылку">#${partNum}.${ruleCounter}</span>
      <span>${titleHtml}</span>
    `;
    mainCol.appendChild(heading);

    const asideCol = document.createElement('aside');
    asideCol.className = 'rule-aside';
    asideCol.innerHTML = renderUserNoteSlot(ruleId);

    section.appendChild(mainCol);
    section.appendChild(asideCol);
    container.appendChild(section);
    return section;
  };

  Array.from(temp.childNodes).forEach(node => {
    if (node.nodeType !== 1) return;

    if (node.tagName === 'H1') {
      const h1 = document.createElement('h1');
      h1.className = 'chapter-header';
      h1.innerHTML = node.innerHTML;
      container.appendChild(h1);
      currentBlock = null;
    } else if (node.tagName === 'H2' || node.tagName === 'H3') {
      currentBlock = createBlock(node.innerHTML);
    } else {
      if (!currentBlock) {
        currentBlock = createBlock(`Раздел ${partNum}`);
      }
      if (node.classList.contains('exception-box') && !node.classList.contains('main-rule')) {
        const sidenote = document.createElement('div');
        sidenote.className = 'sidenote';
        sidenote.innerHTML = `<span class="sidenote-title">На полях • Важно</span>${node.innerText.slice(0, 150)}...`;
        currentBlock.querySelector('.rule-aside').prepend(sidenote);
      }
      currentBlock.querySelector('.rule-main').appendChild(node.cloneNode(true));
    }
  });

  return container.innerHTML;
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

// Построение дерева оглавления слева
function buildTOC() {
  const tree = document.getElementById('toc-tree');
  tree.innerHTML = '';

  loadedParts.forEach((part, idx) => {
    const html = parseMarkdownToHtml(part.raw);
    const tmp = document.createElement('div');
    tmp.innerHTML = html;

    const firstH1 = tmp.querySelector('h1, h2');
    const branchTitle = firstH1 ? firstH1.textContent : `Часть ${part.num}`;

    const branch = document.createElement('div');
    branch.className = `toc-branch ${idx === currentPartIdx ? 'open' : ''}`;

    const headings = Array.from(tmp.querySelectorAll('h2, h3'));
    let hasBmInBranch = false;

    const childrenDiv = document.createElement('div');
    childrenDiv.className = 'toc-children';

    headings.forEach((h, hIdx) => {
      const ruleId = `p${part.num}-r${hIdx + 1}`;
      const isBm = bookmarks.includes(ruleId);
      if (isBm) hasBmInBranch = true;
      if (showOnlyBookmarks && !isBm) return;

      const link = document.createElement('a');
      link.href = `#${ruleId}`;
      link.className = `toc-link ${isBm ? 'has-bm' : ''}`;
      link.innerHTML = `<span class="bm-badge">⚑</span><span>${h.textContent}</span>`;
      link.onclick = (e) => {
        e.preventDefault();
        if (currentPartIdx !== idx) renderPart(idx);
        setTimeout(() => {
          const target = document.getElementById(ruleId);
          if (target) target.scrollIntoView({ behavior: 'smooth' });
          history.replaceState(null, '', `#${ruleId}`);
        }, 50);
        closeMobileMenu();
      };
      childrenDiv.appendChild(link);
    });

    if (showOnlyBookmarks && !hasBmInBranch) return;

    const header = document.createElement('div');
    header.className = `toc-branch-header ${hasBmInBranch ? 'has-bm' : ''}`;
    header.innerHTML = `
      <span><span class="bm-badge">⚑ </span>${branchTitle}</span>
      <span class="toc-arrow">▶</span>
    `;
    header.onclick = () => {
      branch.classList.toggle('open');
      if (currentPartIdx !== idx) renderPart(idx);
    };

    branch.appendChild(header);
    branch.appendChild(childrenDiv);
    tree.appendChild(branch);
  });

  document.getElementById('bookmark-count').textContent = bookmarks.length;
}

// Отрисовка выбранной части
function renderPart(idx) {
  if (!loadedParts[idx]) return;
  currentPartIdx = idx;
  const part = loadedParts[idx];
  const area = document.getElementById('content-area');

  const parsedHtml = parseMarkdownToHtml(part.raw);
  area.innerHTML = buildRuleBlocks(parsedHtml, part.num);

  document.getElementById('part-indicator').textContent = `Часть ${part.num} из ${loadedParts.length}`;
  document.getElementById('prev-part').disabled = idx === 0;
  document.getElementById('next-part').disabled = idx === loadedParts.length - 1;

  document.querySelectorAll('.toc-branch').forEach((b, i) => {
    b.classList.toggle('open', i === idx);
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Клики внутри контента (закладки, заметки, режим проверки, ссылки)
document.getElementById('content-area').addEventListener('click', e => {
  if (e.target.classList.contains('bm-toggle')) {
    const id = e.target.dataset.id;
    if (bookmarks.includes(id)) bookmarks = bookmarks.filter(b => b !== id);
    else bookmarks.push(id);
    storage.set('tagil_bookmarks', bookmarks);
    e.target.classList.toggle('active');
    buildTOC();
  }

  if (e.target.classList.contains('rule-num')) {
    const hash = e.target.dataset.hash;
    history.replaceState(null, '', hash);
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

// Живой поиск
const searchInput = document.getElementById('search-input');
const clearSearch = document.getElementById('clear-search');

searchInput.addEventListener('input', () => {
  const q = searchInput.value.trim().toLowerCase();
  clearSearch.style.display = q ? 'block' : 'none';

  if (!q) {
    renderPart(currentPartIdx);
    return;
  }

  const foundIdx = loadedParts.findIndex(p => p.raw.toLowerCase().includes(q));
  if (foundIdx !== -1 && foundIdx !== currentPartIdx) {
    renderPart(foundIdx);
  }

  const area = document.getElementById('content-area');
  area.querySelectorAll('.rule-main p, .rule-main li, .rule-main td, .rule-main h2').forEach(el => {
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
  renderPart(currentPartIdx);
};

// Фильтр закладок и режим проверки
document.getElementById('filter-bookmarks').onclick = function() {
  showOnlyBookmarks = !showOnlyBookmarks;
  this.classList.toggle('active', showOnlyBookmarks);
  buildTOC();
};

document.getElementById('toggle-quiz').onclick = function() {
  document.body.classList.toggle('quiz-mode');
  this.classList.toggle('active');
};

// Переключение страниц и горячие клавиши
document.getElementById('prev-part').onclick = () => renderPart(currentPartIdx - 1);
document.getElementById('next-part').onclick = () => renderPart(currentPartIdx + 1);

document.addEventListener('keydown', e => {
  if (e.altKey && e.key === 'ArrowRight' && currentPartIdx < loadedParts.length - 1) renderPart(currentPartIdx + 1);
  if (e.altKey && e.key === 'ArrowLeft' && currentPartIdx > 0) renderPart(currentPartIdx - 1);
});

// Кнопка Наверх и мобильное меню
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
  const hash = window.location.hash;
  if (hash && hash.startsWith('#p')) {
    const match = hash.match(/^#p(\d+)-/);
    if (match) {
      const pIdx = loadedParts.findIndex(p => p.num === Number(match[1]));
      if (pIdx !== -1) renderPart(pIdx);
      setTimeout(() => document.querySelector(hash)?.scrollIntoView(), 100);
    }
  }
}

loadAllMarkdownFiles();
