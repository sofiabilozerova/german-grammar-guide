
// Безопасная работа с localStorage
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
let loadedParts = []; // [{ num: 1, title: '...', html: '...' }]
let currentPartIdx = 0;
let showOnlyBookmarks = false;

// Автоматическая загрузка всех файлов texts/1.md, 2.md, 3.md...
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

// Подсветка артиклей der/die/das и оформление блоков
function enhanceHtml(rawHtml, partNum) {
  const temp = document.createElement('div');
  temp.innerHTML = rawHtml;

  // Оборачиваем таблицы
  temp.querySelectorAll('table').forEach(tbl => {
    const wrap = document.createElement('div');
    wrap.className = 'table-container';
    tbl.parentNode.insertBefore(wrap, tbl);
    wrap.appendChild(tbl);
  });

  // Стилизуем цитаты (Главное правило / Исключения)
  temp.querySelectorAll('blockquote').forEach(bq => {
    const box = document.createElement('div');
    const txt = bq.innerText;
    box.className = txt.includes('Главное правило') ? 'exception-box main-rule' : 'exception-box';
    box.innerHTML = bq.innerHTML;
    bq.parentNode.replaceChild(box, bq);
  });

  // Подсветка родов (der / die / das / ein) в жирных немецких словах
  temp.querySelectorAll('strong').forEach(el => {
    const t = el.textContent.trim();
    if (/^der\s/i.test(t)) el.innerHTML = t.replace(/^(der)\b/i, '<span class="hl-der">$1</span>');
    else if (/^die\s/i.test(t)) el.innerHTML = t.replace(/^(die)\b/i, '<span class="hl-die">$1</span>');
    else if (/^das\s/i.test(t)) el.innerHTML = t.replace(/^(das)\b/i, '<span class="hl-das">$1</span>');
    else if (/^(ein|eine|einen|einem|einer|eines)\s/i.test(t)) {
      el.innerHTML = t.replace(/^(ein[a-z]*)\b/i, '<span class="hl-amb">$1</span>');
    }
    el.classList.add('de-term');
  });

  // Разбиваем на двухколоночные блоки .rule-block по заголовкам h2 / h3
  const container = document.createElement('div');
  let currentBlock = null;
  let ruleCounter = 0;

  Array.from(temp.childNodes).forEach(node => {
    if (node.nodeType === 1 && node.tagName === 'H1') {
      const h1 = document.createElement('h1');
      h1.className = 'chapter-header';
      h1.textContent = node.textContent;
      container.appendChild(h1);
      currentBlock = null;
    } else if (node.nodeType === 1 && (node.tagName === 'H2' || node.tagName === 'H3')) {
      ruleCounter++;
      const ruleId = `p${partNum}-r${ruleCounter}`;
      currentBlock = document.createElement('section');
      currentBlock.className = 'rule-block';
      currentBlock.id = ruleId;

      const mainCol = document.createElement('div');
      mainCol.className = 'rule-main';

      const heading = document.createElement('h2');
      const isBm = bookmarks.includes(ruleId);
      heading.innerHTML = `
        <button class="bm-toggle ${isBm ? 'active' : ''}" data-id="${ruleId}" title="В закладки">⚑</button>
        <span class="rule-num" data-hash="#${ruleId}" title="Скопировать ссылку">#${partNum}.${ruleCounter}</span>
        <span>${node.textContent}</span>
      `;
      mainCol.appendChild(heading);

      const asideCol = document.createElement('aside');
      asideCol.className = 'rule-aside';
      asideCol.innerHTML = renderUserNoteSlot(ruleId);

      currentBlock.appendChild(mainCol);
      currentBlock.appendChild(asideCol);
      container.appendChild(currentBlock);
    } else if (currentBlock) {
      // Если это блок исключения/важного — дублируем короткую сноску на поля
      if (node.nodeType === 1 && node.classList.contains('exception-box') && !node.classList.contains('main-rule')) {
        const sidenote = document.createElement('div');
        sidenote.className = 'sidenote';
        sidenote.innerHTML = `<span class="sidenote-title">На полях • Исключение</span>${node.innerText.slice(0, 140)}...`;
        currentBlock.querySelector('.rule-aside').prepend(sidenote);
      }
      currentBlock.querySelector('.rule-main').appendChild(node.cloneNode(true));
    } else if (node.nodeType === 1) {
      container.appendChild(node.cloneNode(true));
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
    const html = marked.parse(part.raw);
    const tmp = document.createElement('div');
    tmp.innerHTML = html;

    const firstH1 = tmp.querySelector('h1, h2');
    const branchTitle = firstH1 ? firstH1.textContent : `Раздел ${part.num}`;

    const branch = document.createElement('div');
    branch.className = `toc-branch ${idx === currentPartIdx ? 'open' : ''}`;
    branch.dataset.partIdx = idx;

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

  const rawHtml = marked.parse(part.raw);
  area.innerHTML = enhanceHtml(rawHtml, part.num);

  document.getElementById('part-indicator').textContent = `Файл ${part.num} из ${loadedParts.length}`;
  document.getElementById('prev-part').disabled = idx === 0;
  document.getElementById('next-part').disabled = idx === loadedParts.length - 1;

  document.querySelectorAll('.toc-branch').forEach((b, i) => {
    b.classList.toggle('open', i === idx);
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Делегирование кликов в контенте (закладки, заметки, режим проверки, копирование ссылки)
document.getElementById('content-area').addEventListener('click', e => {
  // Закладка
  if (e.target.classList.contains('bm-toggle')) {
    const id = e.target.dataset.id;
    if (bookmarks.includes(id)) bookmarks = bookmarks.filter(b => b !== id);
    else bookmarks.push(id);
    storage.set('tagil_bookmarks', bookmarks);
    e.target.classList.toggle('active');
    buildTOC();
  }

  // Копирование ссылки по клику на номер правила
  if (e.target.classList.contains('rule-num')) {
    const hash = e.target.dataset.hash;
    history.replaceState(null, '', hash);
    navigator.clipboard?.writeText(window.location.href);
    const orig = e.target.textContent;
    e.target.textContent = 'Скопировано!';
    setTimeout(() => e.target.textContent = orig, 1000);
  }

  // Снятие блюра в режиме проверки
  if (document.body.classList.contains('quiz-mode')) {
    if (e.target.matches('.hl-der, .hl-die, .hl-das, .hl-amb')) {
      e.target.classList.toggle('revealed');
    }
  }

  // Открытие редактора личной заметки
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

  // Ищем совпадение в загруженных частях
  const foundIdx = loadedParts.findIndex(p => p.raw.toLowerCase().includes(q));
  if (foundIdx !== -1 && foundIdx !== currentPartIdx) {
    renderPart(foundIdx);
  }

  // Подсвечиваем совпадения на текущей странице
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

// Экспорт / Импорт JSON
document.getElementById('export-data').onclick = () => {
  const data = JSON.stringify({ bookmarks, userNotes }, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'german_conspect_backup.json';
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
      buildTOC();
      renderPart(currentPartIdx);
    } catch (err) { alert('Ошибка чтения файла резервной копии.'); }
  };
  reader.readAsText(file);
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
