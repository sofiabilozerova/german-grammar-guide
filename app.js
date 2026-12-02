document.addEventListener('DOMContentLoaded', () => {
  // 1. ИНИЦИАЛИЗАЦИЯ SUPABASE
  const supabaseUrl = 'https://supabase.co';
  const supabaseKey = 'sb_publishable_bnooAdpWFMMj14Vt-4m7_g_SSnnsXKZ';
  let sbClient = null;

  function getSupabase() {
    if (!sbClient && window.supabase && typeof window.supabase.createClient === 'function') {
      sbClient = window.supabase.createClient(supabaseUrl, supabaseKey);
    }
    return sbClient;
  }

  let userBookmarks = JSON.parse(localStorage.getItem('userBookmarks') || '[]');
  let userNotes = JSON.parse(localStorage.getItem('userNotes') || '{}');
  let showOnlyBookmarks = false;
  let currentLoadedFile = '';

  const mainContent = document.getElementById('main-content');
  const loginBtn = document.getElementById('sb-login');
  const emailInput = document.getElementById('sb-email');
  const statusText = document.getElementById('sb-status');

  // 2. ОБЛАЧНАЯ СИНХРОНИЗАЦИЯ
  async function initCloudSync() {
    const client = getSupabase();
    if (!client) return;
    try {
      const { data: { user } } = await client.auth.getUser();
      if (user) {
        const { data } = await client.from('user_data').select('*').eq('user_id', user.id).single();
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
    } catch (err) {
      console.warn('Ошибка синхронизации:', err);
    }
  }

  async function saveUserData() {
    localStorage.setItem('userBookmarks', JSON.stringify(userBookmarks));
    localStorage.setItem('userNotes', JSON.stringify(userNotes));
    const client = getSupabase();
    if (!client) return;
    try {
      const { data: { user } } = await client.auth.getUser();
      if (user) {
        await client.from('user_data').upsert({
          user_id: user.id,
          bookmarks: userBookmarks,
          notes: userNotes
        });
      }
    } catch (err) {
      console.warn('Ошибка сохранения в облако:', err);
    }
  }

  if (loginBtn) {
    loginBtn.addEventListener('click', async () => {
      const client = getSupabase();
      if (!client) {
        alert('Не удалось подключиться к серверу Supabase. Проверьте интернет или отключите блокировщик рекламы.');
        return;
      }
      try {
        const { data: { user } } = await client.auth.getUser();
        if (user) {
          await client.auth.signOut();
          window.location.reload();
          return;
        }
        const email = emailInput.value.trim();
        if (!email) return alert('Введите Email');
        loginBtn.textContent = '...';
        const { error } = await client.auth.signInWithOtp({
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
  }

  // 3. МОБИЛЬНОЕ МЕНЮ И РАСКРЫТИЕ ПАПОК ДЕРЕВА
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
    btn.addEventListener('click', async () => {
      btn.parentElement.classList.toggle('open');
      const file = btn.getAttribute('data-file');
      if (file && currentLoadedFile !== file) {
        await loadHtmlFragment(file);
      }
    });
  });

  // 4. ЗАГРУЗКА ГОТОВЫХ РАЗДЕЛОВ И АВТОСБОРКА ПОДПУНКТОВ В МЕНЮ
  async function loadHtmlFragment(filePath) {
    mainContent.innerHTML = '<div style="padding:40px; color:var(--ink-muted);">Загрузка раздела...</div>';
    try {
      const response = await fetch(`${filePath}?v=${Date.now()}`);
      if (!response.ok) {
        currentLoadedFile = '';
        mainContent.innerHTML = `
          <div class="chapter-header">
            <h1>Раздел в разработке</h1>
            <p class="chapter-lead">Файл <code>${filePath}</code> ещё не загружен в папку <code>texts/</code>.</p>
          </div>`;
        return;
      }
      mainContent.innerHTML = await response.text();
      currentLoadedFile = filePath;

      syncSidebarSubitems(filePath);
      bindInPageInteractions();
      updateBookmarksUI();
      updateNavigationFooter();
    } catch (e) {
      currentLoadedFile = '';
      mainContent.innerHTML = `<div style="padding:24px; color:#BE185D;">Ошибка загрузки: ${e.message}</div>`;
    }
  }

  // Автоматически создаём подпункты в левом меню из заголовков загруженного HTML
  function syncSidebarSubitems(filePath) {
    const folder = document.querySelector(`.tree-chapter[data-folder-file="${filePath}"]`);
    if (!folder) return;
    const subContainer = folder.querySelector('.tree-children');
    if (!subContainer) return;

    subContainer.innerHTML = '';
    const blocks = mainContent.querySelectorAll('.rule-block');

    blocks.forEach((block, index) => {
      const id = block.id;
      const h2 = block.querySelector('h2');
      if (!id || !h2) return;

      // Берём чистый текст заголовка без символа флажка
      const titleText = h2.innerText.replace('⚑', '').trim();
      const leaf = document.createElement('div');
      leaf.className = `tree-leaf ${index === 0 ? 'active' : ''}`;
      leaf.dataset.file = filePath;
      leaf.dataset.anchor = id;
      leaf.innerHTML = `<span class="tree-bm">⚑</span>${titleText}`;

      leaf.addEventListener('click', () => {
        document.querySelectorAll('.tree-leaf').forEach(l => l.classList.remove('active'));
        leaf.classList.add('active');
        if (window.innerWidth <= 1100) toggleMenu();
        const target = document.getElementById(id);
        if (target) {
          window.scrollTo({ top: target.offsetTop - 24, behavior: 'smooth' });
        }
      });

      subContainer.appendChild(leaf);
    });
  }

  // 5. ИНТЕРАКТИВ ВНУТРИ СТРАНИЦЫ
  function bindInPageInteractions() {
    // Закладки у заголовков правил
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

    // Личные заметки на полях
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
        if (addBtn) {
          addBtn.textContent = '✎ Редактировать';
          addBtn.style.display = 'inline-block';
        }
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

  // 6. КАСКАДНЫЕ ЗАКЛАДКИ В ДЕРЕВЕ МЕНЮ И ФИЛЬТР
  function updateBookmarksUI() {
    const countSpan = document.getElementById('bm-count');
    if (countSpan) countSpan.textContent = userBookmarks.length;

    // Отмечаем подпункты в дереве
    document.querySelectorAll('.tree-leaf').forEach(leaf => {
      const anchor = leaf.dataset.anchor;
      const isBm = anchor && userBookmarks.includes(anchor);
      leaf.classList.toggle('bookmarked', Boolean(isBm));
      leaf.classList.toggle('hidden-by-filter', showOnlyBookmarks && !isBm);
    });

    // Каскадно отмечаем родительские главы/разделы (снизу вверх)
    const chapters = Array.from(document.querySelectorAll('.tree-chapter')).reverse();
    chapters.forEach(chapter => {
      const hasAnyBm = chapter.querySelector('.tree-leaf.bookmarked') !== null;
      chapter.classList.toggle('has-bookmark', hasAnyBm);
      if (showOnlyBookmarks) {
        chapter.classList.toggle('hidden-by-filter', !hasAnyBm);
        if (hasAnyBm) chapter.classList.add('open');
      } else {
        chapter.classList.remove('hidden-by-filter');
      }
    });

    // Фильтруем блоки правил на текущей странице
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

  // 7. КЛИКИ ПО ОСНОВНЫМ ПУНКТАМ ДЕРЕВА И НИЖНЯЯ НАВИГАЦИЯ
  document.querySelectorAll('.tree-leaf[data-file]').forEach(leaf => {
    leaf.addEventListener('click', async () => {
      document.querySelectorAll('.tree-leaf').forEach(l => l.classList.remove('active'));
      leaf.classList.add('active');
      if (window.innerWidth <= 1100) toggleMenu();

      const file = leaf.getAttribute('data-file');
      if (currentLoadedFile !== file) {
        await loadHtmlFragment(file);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  function updateNavigationFooter() {
    const mainLeaves = Array.from(document.querySelectorAll('.tree-leaf[data-file]:not([data-anchor])'));
    const idx = mainLeaves.findIndex(l => l.getAttribute('data-file') === currentLoadedFile);
    const prevBtn = document.getElementById('prev-page-btn');
    const nextBtn = document.getElementById('next-page-btn');

    if (prevBtn) {
      prevBtn.style.visibility = idx > 0 ? 'visible' : 'hidden';
      if (idx > 0) {
        prevBtn.textContent = `← Назад: ${mainLeaves[idx - 1].textContent.replace('⚑', '').trim()}`;
        prevBtn.onclick = () => mainLeaves[idx - 1].click();
      }
    }
    if (nextBtn) {
      nextBtn.style.visibility = (idx !== -1 && idx < mainLeaves.length - 1) ? 'visible' : 'hidden';
      if (idx !== -1 && idx < mainLeaves.length - 1) {
        nextBtn.textContent = `Далее: ${mainLeaves[idx + 1].textContent.replace('⚑', '').trim()} →`;
        nextBtn.onclick = () => mainLeaves[idx + 1].click();
      }
    }
  }

  // 8. ПОИСК И КНОПКА НАВЕРХ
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
  window.addEventListener('scroll', () => {
    scrollTopBtn?.classList.toggle('visible', window.scrollY > 300);
  });
  scrollTopBtn?.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  function showToast(msg) {
    const toast = document.getElementById('toast-msg');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2500);
  }

  // ЗАПУСК
  updateBookmarksUI();
  loadHtmlFragment('texts/1-1.html');
  initCloudSync();
});
