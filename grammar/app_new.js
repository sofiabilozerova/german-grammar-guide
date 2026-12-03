document.addEventListener('DOMContentLoaded', async () => {
  const Auth = window.GrammatikAuth;

  let userBookmarks = JSON.parse(localStorage.getItem('userBookmarks') || '[]');
  let userNotes = JSON.parse(localStorage.getItem('userNotes') || '{}');
  let showOnlyBookmarks = false;
  let sectionsMap = {};
  let searchIndex = [];
  let searchScope = 'all'; // 'all' | 'sections' | 'content'
  let activeSectionCode = '1.1';
  let isLoadingChapters = false;

  const mainContent = document.getElementById('main-content');
  const authSidebarBox = document.getElementById('auth-sidebar-box');
  const dbLoadingBanner = document.getElementById('db-loading-banner');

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
    } else {
      authSidebarBox.innerHTML = `
        <span class="auth-guest-text">Демо-режим (глава 1)</span>
        <a href="${Auth.getLoginUrl('/grammar/')}" class="auth-action-btn auth-login-link">Войти</a>
      `;
    }
  }

  function setChaptersLoading(loading) {
    isLoadingChapters = loading;
    if (dbLoadingBanner) {
      dbLoadingBanner.style.display = loading ? 'flex' : 'none';
    }
  }

  // ==================== 2. СИНХРОНИЗАЦИЯ ЗАКЛАДОК И ЗАМЕТОК ====================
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
        body: JSON.stringify({
          bookmarks: userBookmarks,
          notes: userNotes
        })
      });
      if (res.status === 401) {
        renderSidebarAuth();
      }
    } catch (err) {
      console.warn('Ошибка сохранения данных:', err);
    }
  }

  // ==================== 3. ЗАГРУЗКА КОНТЕНТА (1.html + Neon) ====================
  function parseHtmlChunk(html) {
    const temp = document.createElement('div');
    temp.innerHTML = html;

    const secNodes = temp.querySelectorAll('section[data-section]');
    if (secNodes.length > 0) {
      secNodes.forEach(sec => {
        const code = sec.dataset.section;
        if (!sectionsMap[code]) sectionsMap[code] = { headerHtml: '', blocks: [] };
        const hdr = sec.querySelector('.chapter-header');
        if (hdr && !sectionsMap[code].headerHtml) sectionsMap[code].headerHtml = hdr.outerHTML;
        sec.querySelectorAll('.rule-block').forEach(b => sectionsMap[code].blocks.push(b.outerHTML));
      });
    } else {
      const defaultHdr = temp.querySelector('.chapter-header')?.outerHTML || '';
      temp.querySelectorAll('.rule-block').forEach(b => {
        const m = b.id.match(/^rule-(\d+-\d+)/) || b.id.match(/^rule-(\d+)/);
        const code = m ? m[1].replace('-', '.') : '1.1';
        if (!sectionsMap[code]) sectionsMap[code] = { headerHtml: defaultHdr, blocks: [] };
        sectionsMap[code].blocks.push(b.outerHTML);
      });
    }
  }

  async function loadAllContent() {
    sectionsMap = {};

    // 1. Всегда загружаем публичную витрину (/texts/1.html).
    // Локальной загрузки 2.html–19.html нет — они приходят строго из Neon.
    try {
      const firstRes = await fetch(`/texts/1.html?v=${Date.now()}`);
      if (firstRes.ok) {
        parseHtmlChunk(await firstRes.text());
        buildSidebarSubitems();
        rebuildSearchIndex();
        renderSection(activeSectionCode);
      }
    } catch (e) {
      console.warn('Ошибка загрузки демо-главы:', e);
    }

    // 2. Если пользователь авторизован — подтягиваем закрытые главы из Neon (/api/chapters)
    if (Auth?.getSession()) {
      setChaptersLoading(true);
      try {
        const [chaptersRes] = await Promise.all([
          Auth.apiFetch('/api/chapters'),
          loadUserData()
        ]);

        if (chaptersRes.status === 401) {
          renderSidebarAuth();
        } else if (chaptersRes.ok) {
          const data = await chaptersRes.json();
          const rows = Array.isArray(data.chapters) ? data.chapters : [];
          rows.forEach(row => {
            if (row && row.html_content) parseHtmlChunk(row.html_content);
          });
          buildSidebarSubitems();
          rebuildSearchIndex();
          cleanPhantomBookmarks();
          updateBookmarksUI();

          if (searchInput && searchInput.value.trim()) {
            runSearch();
          } else {
            renderSection(activeSectionCode);
          }
        }
      } catch (err) {
        console.warn('Ошибка загрузки глав из Neon:', err);
        showToast('Не удалось загрузить главы из базы');
      } finally {
        setChaptersLoading(false);
      }
    } else {
      cleanPhantomBookmarks();
      updateBookmarksUI();
      if (Object.keys(sectionsMap).length === 0) {
        renderSection(activeSectionCode);
      }
    }
  }

  function cleanPhantomBookmarks() {
    const validIds = new Set();
    Object.values(sectionsMap).forEach(sec => {
      const tmp = document.createElement('div');
      tmp.innerHTML = sec.blocks.join('');
      tmp.querySelectorAll('.rule-block').forEach(b => { if (b.id) validIds.add(b.id); });
    });
    if (validIds.size > 0) {
      const filtered = userBookmarks.filter(id => validIds.has(id));
      if (filtered.length !== userBookmarks.length) {
        userBookmarks = filtered;
        localStorage.setItem('userBookmarks', JSON.stringify(userBookmarks));
      }
    }
  }

  function getSidebarSectionLabel(secCode) {
    const btn = document.querySelector(`.tree-chapter[data-sec="${secCode}"] > .tree-btn`);
    return btn ? btn.innerText.replace(/[⚑▸]/g, '').trim() : `Раздел ${secCode}`;
  }

  function buildSidebarSubitems() {
    Object.entries(sectionsMap).forEach(([secCode, data]) => {
      const folder = document.querySelector(`.tree-chapter[data-sec="${secCode}"]`);
      if (!folder) return;
      const childrenBox = folder.querySelector('.tree-children');
      if (!childrenBox) return;

      childrenBox.innerHTML = '';
      const temp = document.createElement('div');
      temp.innerHTML = data.blocks.join('');

      temp.querySelectorAll('.rule-block').forEach(block => {
        const id = block.id;
        const h2 = block.querySelector('h2');
        if (!id || !h2) return;

        const title = h2.innerText.replace('⚑', '').trim();
        const leaf = document.createElement('div');
        leaf.className = 'tree-leaf';
        leaf.dataset.sec = secCode;
        leaf.dataset.anchor = id;
        leaf.innerHTML = `<span class="tree-bm">⚑</span>${title}`;

        leaf.addEventListener('click', () => {
          clearSearchState();
          if (window.innerWidth <= 1100) toggleMenu();
          if (activeSectionCode !== secCode) renderSection(secCode);
          document.querySelectorAll('.tree-leaf').forEach(l => l.classList.remove('active'));
          leaf.classList.add('active');
          setTimeout(() => {
            const el = document.getElementById(id);
            if (el) window.scrollTo({ top: el.offsetTop - 24, behavior: 'smooth' });
          }, 40);
        });

        childrenBox.appendChild(leaf);
      });
    });
    updateBookmarksUI();
  }

  function renderSection(secCode) {
    activeSectionCode = secCode;
    document.querySelectorAll('.tree-btn').forEach(b => b.classList.toggle('active', b.dataset.openSec === secCode));

    const data = sectionsMap[secCode];
    if (!data || data.blocks.length === 0) {
      const session = Auth?.getSession();

      if (session && isLoadingChapters) {
        mainContent.innerHTML = `
          <div class="loading-state-card">
            <span class="spinner-inline"></span>
            <span>Подключаемся к базе данных и загружаем раздел ${escapeHtml(secCode)}…</span>
          </div>`;
        return;
      }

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
        <div class="chapter-header">
          <div class="chapter-kicker">Раздел ${escapeHtml(secCode)}</div>
          <h1>Раздел пока не добавлен</h1>
          <p class="chapter-lead">Этот раздел ещё не загружен в базу данных Neon.</p>
        </div>`;
      return;
    }

    mainContent.innerHTML = `
      ${data.headerHtml}
      ${data.blocks.join('')}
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

  const bmFilterBtn = document.getElementById('btn-bookmarks');
  bmFilterBtn?.addEventListener('click', () => {
    showOnlyBookmarks = !showOnlyBookmarks;
    bmFilterBtn.classList.toggle('active-bm', showOnlyBookmarks);
    if (searchInput && searchInput.value.trim()) {
      runSearch();
    } else {
      updateBookmarksUI();
    }
  });

  // Мобильное меню и навигация по дереву
  const mobileToggle = document.getElementById('mobile-menu-toggle');
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  const toggleMenu = () => {
    sidebar?.classList.toggle('mobile-open');
    overlay?.classList.toggle('active');
  };
  mobileToggle?.addEventListener('click', toggleMenu);
  overlay?.addEventListener('click', toggleMenu);

  document.querySelectorAll('.tree-btn').forEach(btn => {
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

  function updateNavigationFooter() {
    const allBtns = Array.from(document.querySelectorAll('.tree-btn[data-open-sec]'));
    const idx = allBtns.findIndex(b => b.dataset.openSec === activeSectionCode);
    const prevBtn = document.getElementById('prev-page-btn');
    const nextBtn = document.getElementById('next-page-btn');

    if (prevBtn) {
      prevBtn.style.visibility = idx > 0 ? 'visible' : 'hidden';
      if (idx > 0) {
        prevBtn.textContent = `← Назад: ${allBtns[idx - 1].innerText.replace(/[⚑▸]/g, '').trim()}`;
        prevBtn.onclick = () => allBtns[idx - 1].click();
      }
    }
    if (nextBtn) {
      nextBtn.style.visibility = (idx !== -1 && idx < allBtns.length - 1) ? 'visible' : 'hidden';
      if (idx !== -1 && idx < allBtns.length - 1) {
        nextBtn.textContent = `Далее: ${allBtns[idx + 1].innerText.replace(/[⚑▸]/g, '').trim()} →`;
        nextBtn.onclick = () => allBtns[idx + 1].click();
      }
    }
  }

  // ==================== 4. НОВЫЙ ПОИСК ПО ВСЕМ РАЗДЕЛАМ ====================
  const searchInput = document.getElementById('search-input');
  const searchClear = document.getElementById('search-clear');
  const searchScopeRow = document.getElementById('search-scope-row');
  const scopeButtons = Array.from(document.querySelectorAll('.search-scope-btn'));

  function normalizeText(str) {
    return (str || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function escapeHtml(str) {
    return (str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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
    const end = Math.min(cleanText.length, idx + normQuery.length + 105);
    let part = cleanText.slice(start, end).trim();
    if (start > 0) part = '…' + part;
    if (end < cleanText.length) part = part + '…';

    return highlightQueryHtml(part, rawQuery);
  }

  function rebuildSearchIndex() {
    searchIndex = [];

    Object.entries(sectionsMap).forEach(([secCode, data]) => {
      const menuTitle = getSidebarSectionLabel(secCode);
      const hdrTemp = document.createElement('div');
      hdrTemp.innerHTML = data.headerHtml || '';
      const h1Text = hdrTemp.querySelector('h1')?.textContent?.trim() || '';
      const leadText = hdrTemp.querySelector('.chapter-lead')?.textContent?.trim() || '';
      const sectionTitleText = [menuTitle, h1Text, leadText].filter(Boolean).join(' — ');

      const blocksTemp = document.createElement('div');
      blocksTemp.innerHTML = (data.blocks || []).join('');
      const blocks = Array.from(blocksTemp.querySelectorAll('.rule-block'));

      if (blocks.length === 0) {
        if (sectionTitleText) {
          searchIndex.push({
            secCode,
            anchorId: '',
            sectionLabel: menuTitle || h1Text || `Раздел ${secCode}`,
            ruleTitle: h1Text || menuTitle,
            sectionText: sectionTitleText,
            ruleTitleText: h1Text,
            bodyText: leadText
          });
        }
        return;
      }

      blocks.forEach((block, idx) => {
        const headingEl = block.querySelector('h2, h3, h4');
        const ruleTitle = headingEl
          ? headingEl.textContent.replace(/⚑/g, '').trim()
          : (h1Text || `Правило ${idx + 1}`);

        const clone = block.cloneNode(true);
        clone.querySelectorAll('button, textarea').forEach(el => el.remove());
        const bodyText = clone.textContent.replace(/\s+/g, ' ').trim();

        searchIndex.push({
          secCode,
          anchorId: block.id || '',
          sectionLabel: menuTitle || h1Text || `Раздел ${secCode}`,
          ruleTitle,
          sectionText: sectionTitleText,
          ruleTitleText: ruleTitle,
          bodyText
        });
      });
    });
  }

  function clearSearchState() {
    if (!searchInput) return;
    searchInput.value = '';
    searchClear?.classList.remove('visible');
    if (searchScopeRow) searchScopeRow.style.display = 'none';
  }

  function jumpToSearchResult(secCode, anchorId) {
    clearSearchState();
    if (window.innerWidth <= 1100) toggleMenu();
    renderSection(secCode);

    // Раскрываем нужную ветку в боковом меню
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
        target.classList.add('jump-highlight');
        setTimeout(() => target.classList.remove('jump-highlight'), 1800);
      }
    }, 60);
  }

  function runSearch() {
    const rawQuery = (searchInput?.value || '').trim();
    const normQuery = normalizeText(rawQuery);

    searchClear?.classList.toggle('visible', rawQuery.length > 0);
    if (searchScopeRow) {
      searchScopeRow.style.display = rawQuery.length > 0 ? 'grid' : 'none';
    }

    if (!normQuery) {
      renderSection(activeSectionCode);
      return;
    }

    const matches = [];
    const seenSections = new Set();

    searchIndex.forEach(item => {
      if (showOnlyBookmarks && item.anchorId && !userBookmarks.includes(item.anchorId)) {
        return;
      }

      const inSection = normalizeText(item.sectionText).includes(normQuery);
      const inRuleTitle = normalizeText(item.ruleTitleText).includes(normQuery);
      const inBody = normalizeText(item.bodyText).includes(normQuery);

      if (searchScope === 'sections') {
        if (inSection && !seenSections.has(item.secCode)) {
          seenSections.add(item.secCode);
          matches.push({
            secCode: item.secCode,
            anchorId: '',
            sectionLabel: item.sectionLabel,
            titleHtml: highlightQueryHtml(item.sectionLabel, rawQuery),
            snippetHtml: buildSnippet(item.sectionText, rawQuery)
          });
        }
        return;
      }

      if (searchScope === 'content') {
        if (inRuleTitle || inBody) {
          matches.push({
            secCode: item.secCode,
            anchorId: item.anchorId,
            sectionLabel: item.sectionLabel,
            titleHtml: highlightQueryHtml(item.ruleTitle, rawQuery),
            snippetHtml: buildSnippet(item.bodyText, rawQuery)
          });
        }
        return;
      }

      // Режим 'all' (везде)
      if (inSection || inRuleTitle || inBody) {
        const snippetSource = inBody ? item.bodyText : item.sectionText;
        matches.push({
          secCode: item.secCode,
          anchorId: item.anchorId,
          sectionLabel: item.sectionLabel,
          titleHtml: highlightQueryHtml(item.ruleTitle, rawQuery),
          snippetHtml: buildSnippet(snippetSource, rawQuery)
        });
      }
    });

    const scopeLabels = {
      all: 'везде',
      sections: 'в названиях разделов',
      content: 'в правилах и тексте'
    };

    const cardsHtml = matches.length > 0
      ? matches.map(m => `
          <button type="button" class="search-result-card" data-sec="${escapeHtml(m.secCode)}" data-anchor="${escapeHtml(m.anchorId)}">
            <div class="search-result-sec">${escapeHtml(m.sectionLabel)}</div>
            <div class="search-result-title">${m.titleHtml}</div>
            <div class="search-result-snippet">${m.snippetHtml}</div>
          </button>
        `).join('')
      : `<div class="search-empty">По запросу «${escapeHtml(rawQuery)}» ничего не найдено. Попробуйте переключить фильтр области поиска или изменить слово.</div>`;

    mainContent.innerHTML = `
      <div class="search-results-wrap">
        <div class="search-results-header">
          <div class="search-results-title">Результаты поиска</div>
          <div class="search-results-meta">Запрос: «${escapeHtml(rawQuery)}» · Область: ${scopeLabels[searchScope]} · Найдено: ${matches.length}</div>
        </div>
        <div class="search-results-list">${cardsHtml}</div>
      </div>
    `;

    mainContent.querySelectorAll('.search-result-card').forEach(card => {
      card.addEventListener('click', () => {
        jumpToSearchResult(card.dataset.sec, card.dataset.anchor);
      });
    });
  }

  searchInput?.addEventListener('input', runSearch);
  searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      clearSearchState();
      renderSection(activeSectionCode);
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
      runSearch();
    });
  });

  // ==================== 5. ПРОЧЕЕ ====================
  const scrollTopBtn = document.getElementById('scroll-top');
  window.addEventListener('scroll', () => scrollTopBtn?.classList.toggle('visible', window.scrollY > 300));
  scrollTopBtn?.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  function showToast(msg) {
    const toast = document.getElementById('toast-msg');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2500);
  }

  renderSidebarAuth();
  await loadAllContent();
});
