document.addEventListener('DOMContentLoaded', async () => {
  const Auth = window.GrammatikAuth;

  let userBookmarks = JSON.parse(localStorage.getItem('userBookmarks') || '[]');
  let userNotes = JSON.parse(localStorage.getItem('userNotes') || '{}');
  let showOnlyBookmarks = false;

  // Кэш загруженных разделов: secCode -> { headerHtml, blocksHtml }
  let sectionsMap = {};
  // Динамическое оглавление из /api/toc (для авторизованных)
  let tocSections = [];
  // Локальный индекс для гостевого демо-режима (глава 1.1)
  let localDemoIndex = [];

  let activeSectionCode = '1.1';
  let activeLang = 'all';     // 'all' | 'ru' | 'de'
  let searchScope = 'all';    // 'all' | 'sections' | 'content'
  let isLoadingToc = false;
  let searchTimer = null;
  let searchReqCounter = 0;

  const mainContent = document.getElementById('main-content');
  const tocContainer = document.getElementById('toc-container');
  const authSidebarBox = document.getElementById('auth-sidebar-box');
  const dbLoadingBanner = document.getElementById('db-loading-banner');
  const langFilterRow = document.getElementById('lang-filter-row');
  const langFilterBtns = Array.from(document.querySelectorAll('.lang-filter-btn'));

  const searchInput = document.getElementById('search-input');
  const searchClear = document.getElementById('search-clear');
  const searchScopeRow = document.getElementById('search-scope-row');
  const scopeButtons = Array.from(document.querySelectorAll('.search-scope-btn'));

  // ==================== УТИЛИТЫ ====================
  function escapeHtml(str) {
    return (str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeText(str) {
    return (str || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  }

  function highlightQueryHtml(text, rawQuery) {
    const safeText = escapeHtml(text);
    const cleanQuery = (rawQuery || '').trim();
    if (!cleanQuery) return safeText;
    const escapedQuery = escapeHtml(cleanQuery).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patternStr = escapedQuery.replace(/[её]/gi, '[её]');
    const regex = new RegExp(`(${patternStr})`, 'gi');
    return safeText.replace(regex, '<mark class="search-hl">$1</mark>');
  }

  function buildSnippet(text, rawQuery) {
    const cleanText = (text || '').replace(/\s+/g, ' ').trim();
    if (!cleanText) return '';
    const normText = normalizeText(cleanText);
    const normQuery = normalizeText(rawQuery);
    const idx = normQuery ? normText.indexOf(normQuery) : -1;

    if (idx === -1) {
      return highlightQueryHtml(
        cleanText.length > 180 ? cleanText.slice(0, 180).trimEnd() + '…' : cleanText,
        rawQuery
      );
    }

    const start = Math.max(0, idx - 65);
    const end = Math.min(cleanText.length, idx + normQuery.length + 110);
    let part = cleanText.slice(start, end).trim();
    if (start > 0) part = '…' + part;
    if (end < cleanText.length) part = part + '…';
    return highlightQueryHtml(part, rawQuery);
  }

  function showToast(msg) {
    const toast = document.getElementById('toast-msg');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2500);
  }

  function setTocLoading(loading) {
    isLoadingToc = loading;
    if (dbLoadingBanner) dbLoadingBanner.style.display = loading ? 'flex' : 'none';
  }

  // ==================== 1. ПРОФИЛЬ В САЙДБАРЕ ====================
  function renderSidebarAuth() {
    if (!authSidebarBox) return;
    const session = Auth?.getSession();

    if (session?.user) {
      authSidebarBox.innerHTML = '';

      const userSpan = document.createElement('span');
      userSpan.className = 'auth-user-name';
      userSpan.textContent = `● ${session.user.login}`;

      const logoutBtn = document.createElement('button');
      logoutBtn.type = 'button';
      logoutBtn.className = 'auth-action-btn auth-logout-btn';
      logoutBtn.textContent = 'Выйти';
      logoutBtn.addEventListener('click', () => {
        Auth.clearSession();
        window.location.reload();
      });

      authSidebarBox.append(userSpan, logoutBtn);
      if (langFilterRow) langFilterRow.style.display = 'grid';
    } else {
      authSidebarBox.innerHTML = `
        <span class="auth-guest-text">Демо-режим (глава 1)</span>
        <a href="${Auth.getLoginUrl('/grammar/')}" class="auth-action-btn auth-login-link">Войти</a>
      `;
      if (langFilterRow) langFilterRow.style.display = 'none';
    }
  }

  // ==================== 2. ЗАКЛАДКИ И ЗАМЕТКИ ====================
  async function loadUserData() {
    if (!Auth?.getSession()) return;
    try {
      const res = await Auth.apiFetch('/api/user-data');
      if (res.status === 401) {
        renderSidebarAuth();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        userBookmarks = Array.isArray(data.bookmarks) ? data.bookmarks : [];
        userNotes = data.notes && typeof data.notes === 'object' ? data.notes : {};
        cleanPhantomBookmarks();
        localStorage.setItem('userBookmarks', JSON.stringify(userBookmarks));
        localStorage.setItem('userNotes', JSON.stringify(userNotes));
        updateBookmarksUI();
        bindInPageInteractions();
      }
    } catch (err) {
      console.warn('Ошибка синхронизации профиля:', err);
    }
  }

  async function saveUserData() {
    localStorage.setItem('userBookmarks', JSON.stringify(userBookmarks));
    localStorage.setItem('userNotes', JSON.stringify(userNotes));
    if (!Auth?.getSession()) return;

    try {
      const res = await Auth.apiFetch('/api/user-data', {
        method: 'POST',
        body: JSON.stringify({ bookmarks: userBookmarks, notes: userNotes })
      });
      if (res.status === 401) renderSidebarAuth();
    } catch (err) {
      console.warn('Ошибка сохранения данных:', err);
    }
  }

  function cleanPhantomBookmarks() {
    const validIds = new Set();
    if (tocSections.length > 0) {
      tocSections.forEach(s => (s.rules || []).forEach(r => { if (r.anchorId) validIds.add(r.anchorId); }));
    } else {
      Object.values(sectionsMap).forEach(sec => {
        const tmp = document.createElement('div');
        tmp.innerHTML = sec.blocksHtml || '';
        tmp.querySelectorAll('.rule-block').forEach(b => { if (b.id) validIds.add(b.id); });
      });
    }

    if (validIds.size > 0) {
      const filtered = userBookmarks.filter(id => validIds.has(id));
      if (filtered.length !== userBookmarks.length) {
        userBookmarks = filtered;
        localStorage.setItem('userBookmarks', JSON.stringify(userBookmarks));
      }
    }
  }

  // ==================== 3. ДИНАМИЧЕСКОЕ ОГЛАВЛЕНИЕ (/api/toc) ====================
  function createSectionNode(sec) {
    const wrap = document.createElement('div');
    wrap.className = 'tree-chapter';
    wrap.dataset.sec = sec.sectionCode;
    if (sec.sectionCode === activeSectionCode) wrap.classList.add('open');

    const langClass = sec.lang === 'de' ? 'lang-tag-de' : 'lang-tag-ru';
    const langLabel = sec.lang === 'de' ? 'DE' : 'RU';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tree-btn';
    btn.dataset.openSec = sec.sectionCode;
    if (sec.sectionCode === activeSectionCode) btn.classList.add('active');
    btn.innerHTML = `
      <span class="tree-label"><span class="tree-bm">⚑</span>${escapeHtml(sec.sectionTitle)}</span>
      <span class="tree-meta-right">
        <span class="lang-tag ${langClass}">${langLabel}</span>
        <span class="arrow">▸</span>
      </span>
    `;

    btn.addEventListener('click', () => {
      clearSearchState();
      wrap.classList.toggle('open');
      if (window.innerWidth <= 1100) toggleMenu();
      renderSection(sec.sectionCode);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    const childrenBox = document.createElement('div');
    childrenBox.className = 'tree-children';

    (sec.rules || []).forEach(rule => {
      const leaf = document.createElement('div');
      leaf.className = 'tree-leaf';
      leaf.dataset.sec = sec.sectionCode;
      leaf.dataset.anchor = rule.anchorId;
      leaf.innerHTML = `<span class="tree-bm">⚑</span>${escapeHtml(rule.title)}`;

      leaf.addEventListener('click', () => {
        jumpToSearchResult(sec.sectionCode, rule.anchorId, false);
      });

      childrenBox.appendChild(leaf);
    });

    wrap.append(btn, childrenBox);
    return wrap;
  }

  function renderDynamicToc() {
    if (!tocContainer || tocSections.length === 0) return;

    const filtered = tocSections.filter(s => activeLang === 'all' || s.lang === activeLang);
    tocContainer.innerHTML = '';

    if (filtered.length === 0) {
      tocContainer.innerHTML = `<div style="padding:14px 10px; font-size:13px; color:var(--ink-muted);">Разделы для выбранного языка пока не добавлены.</div>`;
      return;
    }

    let currentPart = null;
    let currentGroup = null;
    let currentGroupChildren = null;

    filtered.forEach(sec => {
      const partName = sec.partTitle || (sec.lang === 'de' ? 'Deutsch (DE)' : 'Разделы');
      if (partName !== currentPart) {
        currentPart = partName;
        currentGroup = null;
        currentGroupChildren = null;

        const partEl = document.createElement('div');
        partEl.className = 'part-title';
        partEl.textContent = partName;
        tocContainer.appendChild(partEl);
      }

      const secNode = createSectionNode(sec);

      if (sec.groupTitle) {
        if (sec.groupTitle !== currentGroup) {
          currentGroup = sec.groupTitle;

          const groupWrap = document.createElement('div');
          groupWrap.className = 'tree-chapter';
          if (sec.sectionCode === activeSectionCode) groupWrap.classList.add('open');

          const groupBtn = document.createElement('button');
          groupBtn.type = 'button';
          groupBtn.className = 'tree-btn';
          groupBtn.innerHTML = `
            <span class="tree-label"><span class="tree-bm">⚑</span>${escapeHtml(sec.groupTitle)}</span>
            <span class="arrow">▸</span>
          `;
          groupBtn.addEventListener('click', () => groupWrap.classList.toggle('open'));

          currentGroupChildren = document.createElement('div');
          currentGroupChildren.className = 'tree-children';

          groupWrap.append(groupBtn, currentGroupChildren);
          tocContainer.appendChild(groupWrap);
        }

        if (sec.sectionCode === activeSectionCode) {
          currentGroupChildren.parentElement.classList.add('open');
        }
        currentGroupChildren.appendChild(secNode);
      } else {
        currentGroup = null;
        currentGroupChildren = null;
        tocContainer.appendChild(secNode);
      }
    });

    updateBookmarksUI();
    updateNavigationFooter();
  }

  // ==================== 4. ЗАГРУЗКА РАЗДЕЛОВ (ЛЕНИВАЯ + ДЕМО 1.1) ====================
  function parseLocalHtmlChunk(html) {
    const temp = document.createElement('div');
    temp.innerHTML = html;

    const secNodes = temp.querySelectorAll('section[data-section]');
    if (secNodes.length > 0) {
      secNodes.forEach(sec => {
        const code = sec.dataset.section;
        const hdr = sec.querySelector('.chapter-header')?.outerHTML || '';
        const blocks = Array.from(sec.querySelectorAll('.rule-block')).map(b => b.outerHTML).join('\n');
        if (!sectionsMap[code]) sectionsMap[code] = { headerHtml: hdr, blocksHtml: blocks };
      });
    } else {
      const hdr = temp.querySelector('.chapter-header')?.outerHTML || '';
      const blocks = Array.from(temp.querySelectorAll('.rule-block')).map(b => b.outerHTML).join('\n');
      sectionsMap['1.1'] = { headerHtml: hdr, blocksHtml: blocks };
    }
  }

  function buildGuestDemoSubitemsAndIndex() {
    localDemoIndex = [];
    Object.entries(sectionsMap).forEach(([secCode, data]) => {
      const folder = document.querySelector(`.tree-chapter[data-sec="${secCode}"]`);
      const childrenBox = folder?.querySelector('.tree-children');
      if (childrenBox) childrenBox.innerHTML = '';

      const hdrTmp = document.createElement('div');
      hdrTmp.innerHTML = data.headerHtml || '';
      const h1Text = hdrTmp.querySelector('h1')?.textContent?.trim() || `Раздел ${secCode}`;

      const tmp = document.createElement('div');
      tmp.innerHTML = data.blocksHtml || '';
      tmp.querySelectorAll('.rule-block').forEach((block, idx) => {
        const id = block.id || '';
        const h = block.querySelector('h2, h3, h4');
        const title = h ? h.textContent.replace(/⚑/g, '').trim() : `Правило ${idx + 1}`;

        if (childrenBox && id) {
          const leaf = document.createElement('div');
          leaf.className = 'tree-leaf';
          leaf.dataset.sec = secCode;
          leaf.dataset.anchor = id;
          leaf.innerHTML = `<span class="tree-bm">⚑</span>${escapeHtml(title)}`;
          leaf.addEventListener('click', () => jumpToSearchResult(secCode, id, false));
          childrenBox.appendChild(leaf);
        }

        const clone = block.cloneNode(true);
        clone.querySelectorAll('button, textarea').forEach(el => el.remove());
        localDemoIndex.push({
          sectionCode: secCode,
          anchorId: id,
          lang: 'ru',
          sectionTitle: h1Text,
          ruleTitle: title,
          bodyText: clone.textContent.replace(/\s+/g, ' ').trim()
        });
      });
    });
  }

  async function ensureSectionLoaded(secCode) {
    if (sectionsMap[secCode]) return true;
    if (!Auth?.getSession()) return false;

    try {
      const res = await Auth.apiFetch(`/api/chapter?sec=${encodeURIComponent(secCode)}`);
      if (res.status === 401) {
        renderSidebarAuth();
        return false;
      }
      if (!res.ok) return false;
      const data = await res.json();
      if (data.section) {
        sectionsMap[secCode] = {
          headerHtml: data.section.headerHtml || '',
          blocksHtml: data.section.blocksHtml || ''
        };
        return true;
      }
    } catch (err) {
      console.warn('Ошибка загрузки раздела:', err);
    }
    return false;
  }

  async function renderSection(secCode) {
    activeSectionCode = secCode;
    document.querySelectorAll('.tree-btn[data-open-sec]').forEach(b => {
      b.classList.toggle('active', b.dataset.openSec === secCode);
    });

    const session = Auth?.getSession();

    if (!sectionsMap[secCode]) {
      if (!session) {
        mainContent.innerHTML = `
          <div class="locked-box">
            <div class="chapter-kicker">Раздел ${escapeHtml(secCode)}</div>
            <h1>Доступно после входа</h1>
            <p>В открытом демо-доступе представлен первый раздел справочника. Войдите в аккаунт, чтобы открыть все главы, сквозной поиск, закладки и личные заметки.</p>
            <a href="${Auth.getLoginUrl('/grammar/')}" class="locked-cta">Войти в аккаунт →</a>
          </div>`;
        return;
      }

      mainContent.innerHTML = `
        <div class="loading-state-card">
          <span class="spinner-inline"></span>
          <span>Загружаем раздел ${escapeHtml(secCode)} из базы Neon…</span>
        </div>`;

      const ok = await ensureSectionLoaded(secCode);
      if (activeSectionCode !== secCode) return;

      if (!ok || !sectionsMap[secCode]) {
        mainContent.innerHTML = `
          <div class="chapter-header">
            <div class="chapter-kicker">Раздел ${escapeHtml(secCode)}</div>
            <h1>Раздел не найден</h1>
            <p class="chapter-lead">Этот раздел ещё не загружен в базу данных Neon.</p>
          </div>`;
        return;
      }
    }

    const data = sectionsMap[secCode];
    mainContent.innerHTML = `
      ${data.headerHtml}
      ${data.blocksHtml}
      <div class="page-footer">
        <button class="nav-btn" id="prev-page-btn" type="button" style="visibility:hidden;">← Назад</button>
        <button class="nav-btn" id="next-page-btn" type="button" style="visibility:hidden;">Далее →</button>
      </div>
    `;

    bindInPageInteractions();
    updateBookmarksUI();
    updateNavigationFooter();
  }

  function bindInPageInteractions() {
    mainContent.querySelectorAll('.bm-toggle').forEach(btn => {
      const ruleId = btn.dataset.bm || btn.closest('.rule-block')?.id;
      if (!ruleId) return;
      btn.classList.toggle('active', userBookmarks.includes(ruleId));

      btn.onclick = async () => {
        if (userBookmarks.includes(ruleId)) {
          userBookmarks = userBookmarks.filter(id => id !== ruleId);
          btn.classList.remove('active');
        } else {
          userBookmarks.push(ruleId);
          btn.classList.add('active');
        }
        updateBookmarksUI();
        await saveUserData();
      };
    });

    mainContent.querySelectorAll('.spoiler').forEach(sp => {
      sp.onclick = () => sp.classList.toggle('revealed');
    });

    mainContent.querySelectorAll('.user-note-slot').forEach(slot => {
      const ruleId = slot.dataset.noteId;
      const addBtn = slot.querySelector('.add-note-btn');
      const editor = slot.querySelector('.note-editor');
      const saveBtn = slot.querySelector('.save-note-btn');
      const textarea = slot.querySelector('textarea');

      let savedText = slot.querySelector('.saved-note-text');
      if (!savedText) {
        savedText = document.createElement('div');
        savedText.className = 'saved-note-text';
        slot.insertBefore(savedText, editor || addBtn);
      }

      if (userNotes[ruleId]) {
        if (textarea) textarea.value = userNotes[ruleId];
        savedText.textContent = userNotes[ruleId];
        savedText.style.display = 'block';
        if (addBtn) { addBtn.textContent = '✎ Редактировать'; addBtn.style.display = 'inline-block'; }
      } else {
        savedText.style.display = 'none';
      }

      if (addBtn) {
        addBtn.onclick = () => {
          editor.style.display = 'block';
          addBtn.style.display = 'none';
          savedText.style.display = 'none';
          textarea?.focus();
        };
      }

      if (saveBtn) {
        saveBtn.onclick = async () => {
          const text = textarea.value.trim();
          if (text) {
            userNotes[ruleId] = text;
            savedText.textContent = text;
            savedText.style.display = 'block';
            if (addBtn) addBtn.textContent = '✎ Редактировать';
          } else {
            delete userNotes[ruleId];
            savedText.style.display = 'none';
            if (addBtn) addBtn.textContent = '+ Добавить заметку';
          }
          editor.style.display = 'none';
          if (addBtn) addBtn.style.display = 'inline-block';
          await saveUserData();
          showToast('Заметка сохранена');
        };
      }
    });
  }

  function updateBookmarksUI() {
    const countSpan = document.getElementById('bm-count');
    if (countSpan) countSpan.textContent = userBookmarks.length;

    document.querySelectorAll('.tree-leaf').forEach(leaf => {
      const isBm = userBookmarks.includes(leaf.dataset.anchor);
      leaf.classList.toggle('bookmarked', isBm);
      leaf.classList.toggle('hidden-by-filter', showOnlyBookmarks && !isBm);
    });

    Array.from(document.querySelectorAll('.tree-chapter')).reverse().forEach(chapter => {
      const hasAnyBm = chapter.querySelector('.tree-leaf.bookmarked') !== null;
      chapter.classList.toggle('has-bookmark', hasAnyBm);
      if (showOnlyBookmarks) {
        chapter.classList.toggle('hidden-by-filter', !hasAnyBm);
        if (hasAnyBm) chapter.classList.add('open');
      } else {
        chapter.classList.remove('hidden-by-filter');
      }
    });

    mainContent.querySelectorAll('.rule-block').forEach(block => {
      block.style.display = (!showOnlyBookmarks || userBookmarks.includes(block.id)) ? '' : 'none';
    });
  }

  function updateNavigationFooter() {
    const allBtns = Array.from(document.querySelectorAll('.tree-btn[data-open-sec]'))
      .filter(b => !b.closest('.hidden-by-filter'));
    const idx = allBtns.findIndex(b => b.dataset.openSec === activeSectionCode);
    const prevBtn = document.getElementById('prev-page-btn');
    const nextBtn = document.getElementById('next-page-btn');

    if (prevBtn) {
      prevBtn.style.visibility = idx > 0 ? 'visible' : 'hidden';
      if (idx > 0) {
        const label = allBtns[idx - 1].querySelector('.tree-label')?.innerText.replace(/⚑/g, '').trim() || 'Назад';
        prevBtn.textContent = `← ${label}`;
        prevBtn.onclick = () => allBtns[idx - 1].click();
      }
    }
    if (nextBtn) {
      nextBtn.style.visibility = (idx !== -1 && idx < allBtns.length - 1) ? 'visible' : 'hidden';
      if (idx !== -1 && idx < allBtns.length - 1) {
        const label = allBtns[idx + 1].querySelector('.tree-label')?.innerText.replace(/⚑/g, '').trim() || 'Далее';
        nextBtn.textContent = `${label} →`;
        nextBtn.onclick = () => allBtns[idx + 1].click();
      }
    }
  }

  // ==================== 5. СЕРВЕРНЫЙ ПОИСК (/api/search) + ДЕМО-ПОИСК ====================
  function clearSearchState() {
    if (!searchInput) return;
    searchInput.value = '';
    searchClear?.classList.remove('visible');
    if (searchScopeRow) searchScopeRow.style.display = 'none';
  }

  async function jumpToSearchResult(secCode, anchorId, highlightBlock = true) {
    clearSearchState();
    if (window.innerWidth <= 1100) toggleMenu();
    await renderSection(secCode);

    const chapterEl = document.querySelector(`.tree-chapter[data-sec="${secCode}"]`);
    if (chapterEl) {
      chapterEl.classList.add('open');
      chapterEl.parentElement?.closest('.tree-chapter')?.classList.add('open');
    }

    if (!anchorId) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    document.querySelectorAll('.tree-leaf').forEach(l => {
      l.classList.toggle('active', l.dataset.anchor === anchorId);
    });

    setTimeout(() => {
      const target = document.getElementById(anchorId);
      if (target) {
        window.scrollTo({ top: target.offsetTop - 24, behavior: 'smooth' });
        if (highlightBlock) {
          target.classList.add('jump-highlight');
          setTimeout(() => target.classList.remove('jump-highlight'), 1800);
        }
      }
    }, 60);
  }

  function renderSearchResults(rawQuery, results) {
    const scopeLabels = {
      all: 'везде',
      sections: 'в названиях разделов',
      content: 'в правилах и тексте'
    };

    const filtered = showOnlyBookmarks
      ? results.filter(r => !r.anchorId || userBookmarks.includes(r.anchorId))
      : results;

    const cardsHtml = filtered.length > 0
      ? filtered.map(m => {
          const langBadge = m.lang
            ? `<span class="lang-tag ${m.lang === 'de' ? 'lang-tag-de' : 'lang-tag-ru'}">${m.lang.toUpperCase()}</span>`
            : '';
          return `
            <button type="button" class="search-result-card" data-sec="${escapeHtml(m.sectionCode)}" data-anchor="${escapeHtml(m.anchorId || '')}">
              <div class="search-result-sec-row">
                <div class="search-result-sec">${escapeHtml(m.sectionTitle)}</div>
                ${langBadge}
              </div>
              <div class="search-result-title">${highlightQueryHtml(m.ruleTitle, rawQuery)}</div>
              <div class="search-result-snippet">${highlightQueryHtml(m.snippet, rawQuery)}</div>
            </button>
          `;
        }).join('')
      : `<div class="search-empty">По запросу «${escapeHtml(rawQuery)}» ничего не найдено. Попробуйте изменить слово или переключить фильтры.</div>`;

    mainContent.innerHTML = `
      <div class="search-results-wrap">
        <div class="search-results-header">
          <div class="search-results-title">Результаты поиска</div>
          <div class="search-results-meta">Запрос: «${escapeHtml(rawQuery)}» · Область: ${scopeLabels[searchScope]} · Найдено: ${filtered.length}</div>
        </div>
        <div class="search-results-list">${cardsHtml}</div>
      </div>
    `;

    mainContent.querySelectorAll('.search-result-card').forEach(card => {
      card.addEventListener('click', () => {
        jumpToSearchResult(card.dataset.sec, card.dataset.anchor, true);
      });
    });
  }

  function runLocalDemoSearch(rawQuery) {
    const normQuery = normalizeText(rawQuery);
    const matches = [];
    const seenSec = new Set();

    localDemoIndex.forEach(item => {
      const inSec = normalizeText(item.sectionTitle).includes(normQuery);
      const inTitle = normalizeText(item.ruleTitle).includes(normQuery);
      const inBody = normalizeText(item.bodyText).includes(normQuery);

      if (searchScope === 'sections') {
        if (inSec && !seenSec.has(item.sectionCode)) {
          seenSec.add(item.sectionCode);
          matches.push({
            sectionCode: item.sectionCode,
            anchorId: '',
            lang: 'ru',
            sectionTitle: item.sectionTitle,
            ruleTitle: item.sectionTitle,
            snippet: item.sectionTitle
          });
        }
        return;
      }

      if ((searchScope === 'content' && (inTitle || inBody)) || (searchScope === 'all' && (inSec || inTitle || inBody))) {
        matches.push({
          sectionCode: item.sectionCode,
          anchorId: item.anchorId,
          lang: 'ru',
          sectionTitle: item.sectionTitle,
          ruleTitle: item.ruleTitle,
          snippet: item.bodyText.slice(0, 240)
        });
      }
    });

    renderSearchResults(rawQuery, matches);
  }

  async function executeSearch() {
    const rawQuery = (searchInput?.value || '').trim();
    searchClear?.classList.toggle('visible', rawQuery.length > 0);
    if (searchScopeRow) searchScopeRow.style.display = rawQuery.length > 0 ? 'grid' : 'none';

    if (!rawQuery) {
      renderSection(activeSectionCode);
      return;
    }

    if (!Auth?.getSession()) {
      runLocalDemoSearch(rawQuery);
      return;
    }

    const reqId = ++searchReqCounter;
    mainContent.innerHTML = `
      <div class="loading-state-card">
        <span class="spinner-inline"></span>
        <span>Ищем «${escapeHtml(rawQuery)}» по базе знаний…</span>
      </div>`;

    try {
      const qs = new URLSearchParams({ q: rawQuery, scope: searchScope, lang: activeLang });
      const res = await Auth.apiFetch(`/api/search?${qs.toString()}`);
      if (reqId !== searchReqCounter) return;

      if (res.status === 401) {
        renderSidebarAuth();
        runLocalDemoSearch(rawQuery);
        return;
      }
      if (!res.ok) throw new Error('Search failed');

      const data = await res.json();
      renderSearchResults(rawQuery, Array.isArray(data.results) ? data.results : []);
    } catch (err) {
      if (reqId !== searchReqCounter) return;
      mainContent.innerHTML = `<div class="search-empty">Не удалось выполнить поиск. Попробуйте ещё раз.</div>`;
    }
  }

  function scheduleSearch(immediate = false) {
    clearTimeout(searchTimer);
    if (immediate || !Auth?.getSession()) {
      executeSearch();
    } else {
      const rawQuery = (searchInput?.value || '').trim();
      searchClear?.classList.toggle('visible', rawQuery.length > 0);
      if (searchScopeRow) searchScopeRow.style.display = rawQuery.length > 0 ? 'grid' : 'none';
      if (!rawQuery) {
        renderSection(activeSectionCode);
        return;
      }
      searchTimer = setTimeout(executeSearch, 280);
    }
  }

  // ==================== 6. ОБРАБОТЧИКИ UI ====================
  searchInput?.addEventListener('input', () => scheduleSearch(false));
  searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      clearSearchState();
      renderSection(activeSectionCode);
    } else if (e.key === 'Enter') {
      scheduleSearch(true);
    }
  });

  searchClear?.addEventListener('click', () => {
    clearSearchState();
    renderSection(activeSectionCode);
    searchInput?.focus();
  });

  scopeButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      searchScope = btn.dataset.scope || 'all';
      scopeButtons.forEach(b => b.classList.toggle('active', b === btn));
      scheduleSearch(true);
    });
  });

  langFilterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      activeLang = btn.dataset.lang || 'all';
      langFilterBtns.forEach(b => b.classList.toggle('active', b === btn));
      renderDynamicToc();
      if (searchInput && searchInput.value.trim()) {
        scheduleSearch(true);
      }
    });
  });

  const bmFilterBtn = document.getElementById('btn-bookmarks');
  bmFilterBtn?.addEventListener('click', () => {
    showOnlyBookmarks = !showOnlyBookmarks;
    bmFilterBtn.classList.toggle('active-bm', showOnlyBookmarks);
    if (searchInput && searchInput.value.trim()) {
      scheduleSearch(true);
    } else {
      updateBookmarksUI();
    }
  });

  const mobileToggle = document.getElementById('mobile-menu-toggle');
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  const toggleMenu = () => {
    sidebar?.classList.toggle('mobile-open');
    overlay?.classList.toggle('active');
  };
  mobileToggle?.addEventListener('click', toggleMenu);
  overlay?.addEventListener('click', toggleMenu);

  // Обработчики для статического меню (работают в гостевом режиме до загрузки /api/toc)
  document.querySelectorAll('#toc-container .tree-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const sec = btn.dataset.openSec;
      if (sec) clearSearchState();
      btn.parentElement.classList.toggle('open');
      if (sec) {
        if (window.innerWidth <= 1100) toggleMenu();
        renderSection(sec);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  });

  const scrollTopBtn = document.getElementById('scroll-top');
  window.addEventListener('scroll', () => scrollTopBtn?.classList.toggle('visible', window.scrollY > 300));
  scrollTopBtn?.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  // ==================== 7. ИНИЦИАЛИЗАЦИЯ ====================
  renderSidebarAuth();

  if (Auth?.getSession()) {
    // Авторизованный режим: оглавление из /api/toc + ленивая загрузка открытого раздела
    setTocLoading(true);
    try {
      const [tocRes] = await Promise.all([
        Auth.apiFetch('/api/toc'),
        loadUserData(),
        renderSection(activeSectionCode)
      ]);

      if (tocRes.status === 401) {
        renderSidebarAuth();
      } else if (tocRes.ok) {
        const data = await tocRes.json();
        tocSections = Array.isArray(data.sections) ? data.sections : [];
        cleanPhantomBookmarks();
        renderDynamicToc();
      }
    } catch (err) {
      console.warn('Ошибка загрузки оглавления:', err);
      showToast('Не удалось загрузить оглавление');
    } finally {
      setTocLoading(false);
    }
  } else {
    // Гостевой демо-режим: только локальная глава /texts/1.html
    try {
      const res = await fetch(`/texts/1.html?v=${Date.now()}`);
      if (res.ok) {
        parseLocalHtmlChunk(await res.text());
        buildGuestDemoSubitemsAndIndex();
      }
    } catch (err) {
      console.warn('Ошибка загрузки демо-главы:', err);
    }
    cleanPhantomBookmarks();
    updateBookmarksUI();
    renderSection(activeSectionCode);
  }
});
