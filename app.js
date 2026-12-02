document.addEventListener('DOMContentLoaded', async () => {
  // 1. SUPABASE
  const supabaseUrl = 'https://supabase.co';
  const supabaseKey = 'sb_publishable_bnooAdpWFMMj14Vt-4m7_g_SSnnsXKZ';
  let sbClient = null;

  try {
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      sbClient = window.supabase.createClient(supabaseUrl, supabaseKey);
    }
  } catch (e) { console.warn('Supabase init warning:', e); }

  let userBookmarks = JSON.parse(localStorage.getItem('userBookmarks') || '[]');
  let userNotes = JSON.parse(localStorage.getItem('userNotes') || '{}');
  let showOnlyBookmarks = false;
  let sectionsMap = {};
  let activeSectionCode = '1.1';

  const mainContent = document.getElementById('main-content');
  const loginBtn = document.getElementById('sb-login');
  const emailInput = document.getElementById('sb-email');
  const statusText = document.getElementById('sb-status');

  // 2. ОБЛАЧНАЯ СИНХРОНИЗАЦИЯ
  async function initCloudSync() {
    if (!sbClient) return;
    try {
      const { data: { user } } = await sbClient.auth.getUser();
      if (user) {
        const { data } = await sbClient.from('user_data').select('*').eq('user_id', user.id).single();
        if (data) {
          userBookmarks = data.bookmarks || [];
          userNotes = data.notes || {};
        }
        statusText.textContent = 'Синхронизация включена';
        loginBtn.textContent = 'Выйти';
        emailInput.style.display = 'none';
        updateBookmarksUI();
        bindInPageInteractions();
      }
    } catch (err) { console.warn('Cloud sync error:', err); }
  }

  async function saveUserData() {
    localStorage.setItem('userBookmarks', JSON.stringify(userBookmarks));
    localStorage.setItem('userNotes', JSON.stringify(userNotes));
    if (!sbClient) return;
    try {
      const { data: { user } } = await sbClient.auth.getUser();
      if (user) {
        await sbClient.from('user_data').upsert({
          user_id: user.id,
          bookmarks: userBookmarks,
          notes: userNotes
        });
      }
    } catch (err) { console.warn('Save error:', err); }
  }

  loginBtn?.addEventListener('click', async () => {
    if (!sbClient) return alert('Нет связи с сервером облака.');
    try {
      const { data: { user } } = await sbClient.auth.getUser();
      if (user) {
        await sbClient.auth.signOut();
        window.location.reload();
        return;
      }
      const email = emailInput.value.trim();
      if (!email) return alert('Введите Email');
      loginBtn.textContent = '...';
      const { error } = await sbClient.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: 'https://github.io' }
      });
      loginBtn.textContent = 'Войти';
      if (error) throw error;
      alert('Ссылка для входа отправлена на почту!');
    } catch (err) {
      alert('Ошибка входа: ' + err.message);
      loginBtn.textContent = 'Войти';
    }
  });

  // 3. АВТОМАТИЧЕСКАЯ ЗАГРУЗКА ВСЕХ ФАЙЛОВ texts/1.html ... 25.html
  async function loadAllContent() {
    mainContent.innerHTML = '<div style="padding:40px; color:var(--ink-muted);">Загрузка конспекта...</div>';
    sectionsMap = {};

    // Проверяем параллельно все возможные файлы от 1.html до 25.html
    const fileNumbers = Array.from({ length: 25 }, (_, i) => i + 1);
    const results = await Promise.all(
      fileNumbers.map(async (num) => {
        try {
          const res = await fetch(`texts/${num}.html?v=${Date.now()}`);
          if (!res.ok) return null;
          return { num, html: await res.text() };
        } catch (e) {
          return null;
        }
      })
    );

    // Обрабатываем только те файлы, которые реально существуют в папке
    results.filter(Boolean).forEach(({ html }) => {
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
    });

    buildSidebarSubitems();
    renderSection(activeSectionCode);
  }

  // Автоматическая сборка подпунктов в левом меню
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
          if (activeSectionCode !== secCode) {
            renderSection(secCode);
          }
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
  }

  // Отрисовка выбранного раздела
  function renderSection(secCode) {
    activeSectionCode = secCode;
    document.querySelectorAll('.tree-btn').forEach(b => b.classList.toggle('active', b.dataset.openSec === secCode));

    const data = sectionsMap[secCode];
    if (!data || data.blocks.length === 0) {
      mainContent.innerHTML = `
        <div class="chapter-header">
          <div class="chapter-kicker">Раздел ${secCode}</div>
          <h1>Раздел ещё не загружен</h1>
          <p class="chapter-lead">Просто загрузи следующий готовый файл (<code>texts/2.html</code>, <code>texts/3.html</code>...) в папку <code>texts/</code> — он появится здесь автоматически.</p>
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

  // 4. ИНТЕРАКТИВ ВНУТРИ ЛИСТА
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

  // 5. КАСКАДНЫЕ ЗАКЛАДКИ И ФИЛЬТР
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

  // 6. НАВИГАЦИЯ ПО МЕНЮ И КНОПКИ ВНИЗУ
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

  // 7. ПОИСК И КНОПКА НАВЕРХ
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
  initCloudSync();
});
