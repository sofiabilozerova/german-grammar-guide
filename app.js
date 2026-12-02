document.addEventListener('DOMContentLoaded', () => {
  // 1. БЕЗОПАСНАЯ ИНИЦИАЛИЗАЦИЯ SUPABASE
  const supabaseUrl = 'https://supabase.co';
  const supabaseKey = 'sb_publishable_bnooAdpWFMMj14Vt-4m7_g_SSnnsXKZ';
  let sbClient = null;

  try {
    if (window.supabase && window.supabase.createClient) {
      sbClient = window.supabase.createClient(supabaseUrl, supabaseKey);
    }
  } catch (e) {
    console.warn('Supabase не загрузился, работаем локально:', e);
  }

  let userBookmarks = JSON.parse(localStorage.getItem('userBookmarks') || '[]');
  let userNotes = JSON.parse(localStorage.getItem('userNotes') || '{}');
  let showOnlyBookmarks = false;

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
    } catch (err) {
      console.warn('Ошибка синхронизации:', err);
    }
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
    } catch (err) {
      console.warn('Ошибка сохранения в облако:', err);
    }
  }

  if (loginBtn) {
    loginBtn.addEventListener('click', async () => {
      if (!sbClient) return alert('Сервис облака временно недоступен. Заметки сохраняются в браузере.');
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
  }

  // 3. МЕНЮ И НАВИГАЦИЯ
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
    });
  });

  // 4. ЗАГРУЗКА ГОТОВЫХ РАЗДЕЛОВ (texts/1-1.html и др.)
  async function loadHtmlFragment(filePath) {
    mainContent.innerHTML = '<div style="padding:40px; color:var(--ink-muted);">Загрузка раздела...</div>';
    try {
      const response = await fetch(`${filePath}?v=${Date.now()}`);
      if (!response.ok) {
        mainContent.innerHTML = `
          <div class="chapter-header">
            <h1>Раздел в разработке</h1>
            <p class="chapter-lead">Файл <code>${filePath}</code> ещё не загружен в папку <code>texts/</code>.</p>
          </div>`;
        return;
      }
      mainContent.innerHTML = await response.text();
      bindInPageInteractions();
      updateNavigationFooter();
    } catch (e) {
      mainContent.innerHTML = `<div style="padding:24px; color:#BE185D;">Ошибка загрузки: ${e.message}</div>`;
    }
  }

  // 5. ИНТЕРАКТИВ ВНУТРИ СТРАНИЦЫ
  function bindInPageInteractions() {
    // Якоря
    mainContent.querySelectorAll('a[href^="#"]').forEach(anchor => {
      anchor.onclick = function (e) {
        e.preventDefault();
        const targetEl = document.getElementById(this.getAttribute('href').slice(1));
        if (targetEl) window.scrollTo({ top: targetEl.offsetTop - 20, behavior: 'smooth' });
      };
    });

    // Закладки
    mainContent.querySelectorAll('.bm-toggle').forEach(btn => {
      const ruleId = btn.dataset.bm;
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

    // Спойлеры
    mainContent.querySelectorAll('.spoiler').forEach(sp => {
      sp.onclick = () => sp.classList.toggle('revealed');
    });

    // Личные заметки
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

  function updateBookmarksUI() {
    const countSpan = document.getElementById('bm-count');
    if (countSpan) countSpan.textContent = userBookmarks.length;

    // Фильтр «Только закладки»
    mainContent.querySelectorAll('.rule-block').forEach(block => {
      if (!showOnlyBookmarks) {
        block.style.display = '';
      } else {
        block.style.display = userBookmarks.includes(block.id) ? '' : 'none';
      }
    });
  }

  const bmFilterBtn = document.getElementById('btn-bookmarks');
  bmFilterBtn?.addEventListener('click', () => {
    showOnlyBookmarks = !showOnlyBookmarks;
    bmFilterBtn.classList.toggle('active-bm', showOnlyBookmarks);
    updateBookmarksUI();
  });

  // 6. КЛИКИ ПО ДЕРЕВУ И НИЖНЯЯ НАВИГАЦИЯ
  document.querySelectorAll('.tree-leaf[data-file]').forEach(leaf => {
    leaf.addEventListener('click', () => {
      document.querySelectorAll('.tree-leaf').forEach(l => l.classList.remove('active'));
      leaf.classList.add('active');
      if (window.innerWidth <= 1100) toggleMenu();
      window.scrollTo({ top: 0, behavior: 'auto' });
      loadHtmlFragment(leaf.getAttribute('data-file'));
    });
  });

  function updateNavigationFooter() {
    const leaves = Array.from(document.querySelectorAll('.tree-leaf[data-file]'));
    const idx = leaves.findIndex(l => l.classList.contains('active'));
    const prevBtn = document.getElementById('prev-page-btn');
    const nextBtn = document.getElementById('next-page-btn');

    if (prevBtn) {
      prevBtn.style.visibility = idx > 0 ? 'visible' : 'hidden';
      if (idx > 0) {
        prevBtn.textContent = `← Назад: ${leaves[idx - 1].textContent.replace('⚑', '').trim()}`;
        prevBtn.onclick = () => leaves[idx - 1].click();
      }
    }
    if (nextBtn) {
      nextBtn.style.visibility = idx < leaves.length - 1 ? 'visible' : 'hidden';
      if (idx < leaves.length - 1) {
        nextBtn.textContent = `Далее: ${leaves[idx + 1].textContent.replace('⚑', '').trim()} →`;
        nextBtn.onclick = () => leaves[idx + 1].click();
      }
    }
  }

  // 7. РЕЖИМ ПРОВЕРКИ И ПОИСК
  const quizBtn = document.getElementById('btn-quiz-mode');
  quizBtn?.addEventListener('click', () => {
    quizBtn.classList.toggle('active-quiz');
    document.body.classList.toggle('quiz-mode');
    if (!document.body.classList.contains('quiz-mode')) {
      document.querySelectorAll('.peeked').forEach(el => el.classList.remove('peeked'));
    }
  });

  mainContent.addEventListener('click', e => {
    if (document.body.classList.contains('quiz-mode') && e.target.tagName === 'SPAN' && e.target.className.includes('hl-')) {
      e.target.classList.toggle('peeked');
    }
  });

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

  // ЗАПУСК: сначала мгновенно грузим страницу, затем подключаем облако
  updateBookmarksUI();
  const initialFile = document.querySelector('.tree-leaf.active')?.getAttribute('data-file');
  if (initialFile) loadHtmlFragment(initialFile);
  initCloudSync();
});
