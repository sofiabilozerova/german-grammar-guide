document.addEventListener('DOMContentLoaded', async () => {
  const PROJECT_ID = 'qzejybxmmtfwwrncimra';
  const SUPABASE_URL = 'https://' + PROJECT_ID + '.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_bnooAdpWFMMj14Vt-4m7_g_SSnnsXKZ';

  let sbSession = JSON.parse(localStorage.getItem('sb_session') || 'null');
  let authMode = 'login'; // 'login' | 'register'

  let userBookmarks = JSON.parse(localStorage.getItem('userBookmarks') || '[]');
  let userNotes = JSON.parse(localStorage.getItem('userNotes') || '{}');
  let showOnlyBookmarks = false;
  let sectionsMap = {};
  let activeSectionCode = '1.1';

  const mainContent = document.getElementById('main-content');
  const tabLogin = document.getElementById('tab-login');
  const tabRegister = document.getElementById('tab-register');
  const authTabs = document.getElementById('auth-tabs');
  const authFields = document.getElementById('auth-fields');
  const authHint = document.getElementById('auth-hint');
  const loginInput = document.getElementById('sb-login-input');
  const passInput = document.getElementById('sb-pass-input');
  const submitBtn = document.getElementById('sb-submit-btn');
  const statusText = document.getElementById('sb-status');

  // 1. АВТОРИЗАЦИЯ ЧЕРЕЗ SUPABASE AUTH (под капотом login@grammatik.local)
  async function sbFetch(path, options = {}) {
    const headers = {
      'apikey': SUPABASE_KEY,
      'Content-Type': 'application/json',
      ...(sbSession?.access_token ? { 'Authorization': `Bearer ${sbSession.access_token}` } : {}),
      ...(options.headers || {})
    };
    return fetch(`${SUPABASE_URL}${path}`, { ...options, headers });
  }

  async function refreshSessionToken() {
    if (!sbSession?.refresh_token) return false;
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { 'apikey': SUPABASE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: sbSession.refresh_token })
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (data.access_token) {
        sbSession = {
          access_token: data.access_token,
          refresh_token: data.refresh_token || sbSession.refresh_token,
          user_id: data.user?.id || sbSession.user_id,
          login: sbSession.login
        };
        localStorage.setItem('sb_session', JSON.stringify(sbSession));
        return true;
      }
    } catch (e) {
      console.warn('Refresh error:', e);
    }
    return false;
  }

  // Переключение вкладок Вход / Регистрация + показ требований
  tabLogin?.addEventListener('click', () => {
    authMode = 'login';
    tabLogin.classList.add('active-bm');
    tabRegister.classList.remove('active-bm');
    submitBtn.textContent = 'Войти';
    if (authHint) authHint.style.display = 'none';
  });

  tabRegister?.addEventListener('click', () => {
    authMode = 'register';
    tabRegister.classList.add('active-bm');
    tabLogin.classList.remove('active-bm');
    submitBtn.textContent = 'Создать';
    if (authHint) authHint.style.display = 'block';
  });

  function renderLoggedInState() {
    if (!sbSession?.user_id) return;
    authTabs.style.display = 'none';
    authFields.style.display = 'none';
    statusText.innerHTML = '';

    const userSpan = document.createElement('span');
    userSpan.style.cssText = 'color:#15803D; font-weight:500;';
    userSpan.textContent = `● ${sbSession.login || 'Профиль'}`;

    const logoutBtn = document.createElement('button');
    logoutBtn.type = 'button';
    logoutBtn.textContent = 'Выйти';
    logoutBtn.style.cssText = 'background:none; border:1px solid var(--rule-light); border-radius:4px; padding:2px 8px; font-size:11.5px; cursor:pointer; color:var(--ink-muted);';
    logoutBtn.addEventListener('click', () => {
      localStorage.removeItem('sb_session');
      localStorage.removeItem('userBookmarks');
      localStorage.removeItem('userNotes');
      window.location.reload();
    });

    statusText.append(userSpan, logoutBtn);
  }

  async function initCloudSync() {
    if (!sbSession?.access_token) return;

    try {
      let res = await sbFetch(`/rest/v1/user_data?user_id=eq.${sbSession.user_id}&select=*`);
      if (res.status === 401 && await refreshSessionToken()) {
        res = await sbFetch(`/rest/v1/user_data?user_id=eq.${sbSession.user_id}&select=*`);
      }

      if (res.status === 401) {
        sbSession = null;
        localStorage.removeItem('sb_session');
        return;
      }

      renderLoggedInState();

      if (res.ok) {
        const rows = await res.json();
        if (rows && rows.length > 0) {
          userBookmarks = rows[0].bookmarks || [];
          userNotes = rows[0].notes || {};
          cleanPhantomBookmarks();
          localStorage.setItem('userBookmarks', JSON.stringify(userBookmarks));
          localStorage.setItem('userNotes', JSON.stringify(userNotes));
          updateBookmarksUI();
          bindInPageInteractions();
        }
      }
    } catch (err) {
      console.warn('Ошибка синхронизации:', err);
    }
  }

  async function saveUserData() {
    localStorage.setItem('userBookmarks', JSON.stringify(userBookmarks));
    localStorage.setItem('userNotes', JSON.stringify(userNotes));
    if (!sbSession?.user_id) return;

    const payload = JSON.stringify({
      user_id: sbSession.user_id,
      bookmarks: userBookmarks,
      notes: userNotes
    });

    try {
      let res = await sbFetch('/rest/v1/user_data?on_conflict=user_id', {
        method: 'POST',
        headers: { 'Prefer': 'resolution=merge-duplicates' },
        body: payload
      });

      if (res.status === 401 && await refreshSessionToken()) {
        res = await sbFetch('/rest/v1/user_data?on_conflict=user_id', {
          method: 'POST',
          headers: { 'Prefer': 'resolution=merge-duplicates' },
          body: payload
        });
      }
      if (!res.ok) console.error('Ошибка записи:', await res.text());
    } catch (err) {
      console.warn('Save error:', err);
    }
  }

  // Обработка Входа и Регистрации
  submitBtn?.addEventListener('click', async () => {
    const rawLogin = loginInput.value.trim().toLowerCase();
    const pass = passInput.value.trim();

    if (!rawLogin || !pass) {
      return alert('Введите логин и пароль.');
    }
    if (!/^[a-z0-9._-]{3,24}$/.test(rawLogin)) {
      return alert('Логин должен содержать от 3 до 24 символов (только латинские буквы, цифры, точка или подчёркивание).');
    }
    if (pass.length < 6) {
      return alert('Пароль должен быть не короче 6 символов.');
    }

    const fakeEmail = `${rawLogin}@grammatik.local`;
    const origText = submitBtn.textContent;
    submitBtn.textContent = '...';
    submitBtn.disabled = true;

    try {
      if (authMode === 'register') {
        const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
          method: 'POST',
          headers: { 'apikey': SUPABASE_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: fakeEmail, password: pass })
        });
        const data = await res.json();

        if (!res.ok) {
          const msg = (data.msg || data.error_description || '').toLowerCase();
          if (msg.includes('already registered')) {
            throw new Error(`Логин «${rawLogin}» уже занят! Придумайте другой или перейдите во вкладку «Вход».`);
          }
          throw new Error(data.msg || 'Не удалось создать аккаунт');
        }

        if (data.access_token && data.user) {
          sbSession = {
            access_token: data.access_token,
            refresh_token: data.refresh_token,
            user_id: data.user.id,
            login: rawLogin
          };
          localStorage.setItem('sb_session', JSON.stringify(sbSession));
          await saveUserData();
          renderLoggedInState();
          showToast(`Аккаунт «${rawLogin}» создан!`);
        } else {
          alert('Проверьте, что в настройках Supabase выключено Confirm email.');
        }
      } else {
        const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: { 'apikey': SUPABASE_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: fakeEmail, password: pass })
        });
        const data = await res.json();

        if (!res.ok) {
          throw new Error('Неверный логин или пароль.');
        }

        sbSession = {
          access_token: data.access_token,
          refresh_token: data.refresh_token,
          user_id: data.user.id,
          login: rawLogin
        };
        localStorage.setItem('sb_session', JSON.stringify(sbSession));
        await initCloudSync();
        showToast(`Добро пожаловать, ${rawLogin}!`);
      }
    } catch (err) {
      alert(err.message);
    } finally {
      submitBtn.textContent = origText;
      submitBtn.disabled = false;
    }
  });

  passInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitBtn?.click();
  });

  // 2. ЗАГРУЗКА КОНТЕНТА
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
    try {
      const firstRes = await fetch(`texts/1.html?v=${Date.now()}`);
      if (firstRes.ok) {
        parseHtmlChunk(await firstRes.text());
        buildSidebarSubitems();
        renderSection(activeSectionCode);
      }
    } catch (e) { console.warn(e); }

    const extraNums = Array.from({ length: 19 }, (_, i) => i + 2);
    const results = await Promise.all(
      extraNums.map(async (num) => {
        try {
          const res = await fetch(`texts/${num}.html`);
          return res.ok ? await res.text() : null;
        } catch (e) { return null; }
      })
    );

    const loadedExtras = results.filter(Boolean);
    if (loadedExtras.length > 0) {
      loadedExtras.forEach(parseHtmlChunk);
      buildSidebarSubitems();
      if (!sectionsMap[activeSectionCode]) renderSection(activeSectionCode);
    } else if (Object.keys(sectionsMap).length === 0) {
      renderSection(activeSectionCode);
    }

    cleanPhantomBookmarks();
    updateBookmarksUI();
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
      mainContent.innerHTML = `
        <div class="chapter-header">
          <div class="chapter-kicker">Раздел ${secCode}</div>
          <h1>Раздел ещё не загружен</h1>
          <p class="chapter-lead">Загрузи следующий готовый файл (<code>texts/2.html</code>, <code>texts/3.html</code>...) в папку <code>texts/</code> — он появится здесь автоматически.</p>
        </div>`;
      return;
    }

    mainContent.innerHTML = `
      ${data.headerHtml}
      ${data.blocks.join('')}
      <div class="page-footer">
        <button class="nav-btn" id="prev-page-btn" style="visibility:hidden;">← Назад</button>
        <button class="nav-btn" id="next-page-btn" style="visibility:hidden;">Далее →</button>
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
    updateBookmarksUI();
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

  document.querySelectorAll('.tree-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.parentElement.classList.toggle('open');
      const sec = btn.dataset.openSec;
      if (sec) {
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

  const searchInput = document.getElementById('search-input');
  const searchClear = document.getElementById('search-clear');
  searchInput?.addEventListener('input', () => {
    const val = searchInput.value.toLowerCase();
    searchClear.style.display = val ? 'block' : 'none';
    mainContent.querySelectorAll('p, .ex-row, tr, h2, h3, li').forEach(el => {
      el.style.display = (!val || el.textContent.toLowerCase().includes(val)) ? '' : 'none';
    });
  });
  searchClear?.addEventListener('click', () => {
    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input'));
  });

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

  await loadAllContent();
  await initCloudSync();
});
