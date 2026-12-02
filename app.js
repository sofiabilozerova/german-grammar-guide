// 1. Инициализация Supabase
const supabaseUrl = 'https://qzejybxmmtfwwrncimra.supabase.co';
const supabaseKey = 'sb_publishable_bnooAdpWFMMj14Vt-4m7_g_SSnnsXKZ';
const sbClient = window.supabase.createClient(supabaseUrl, supabaseKey);

// Глобальное хранилище пользователя
let userBookmarks = [];
let userNotes = {};

document.addEventListener('DOMContentLoaded', async () => {

    // --- АВТОРИЗАЦИЯ И СИНХРОНИЗАЦИЯ ---
    const loginBtn = document.getElementById('sb-login');
    const emailInput = document.getElementById('sb-email');
    const statusText = document.getElementById('sb-status');

    async function loadUserData() {
        try {
            const { data: { user } } = await sbClient.auth.getUser();
            if (user) {
                const { data, error } = await sbClient.from('user_data').select('*').eq('user_id', user.id).single();
                if (data) {
                    userBookmarks = data.bookmarks || [];
                    userNotes = data.notes || {};
                }
                statusText.textContent = "Синхронизация включена";
                loginBtn.textContent = "Выйти";
                emailInput.style.display = "none";
                updateBookmarksUI();
            } else {
                // Если оффлайн, грузим из localStorage
                userBookmarks = JSON.parse(localStorage.getItem('userBookmarks')) || [];
                userNotes = JSON.parse(localStorage.getItem('userNotes')) || {};
                updateBookmarksUI();
            }
        } catch (err) {
            console.warn("Cloud connection error:", err);
            userBookmarks = JSON.parse(localStorage.getItem('userBookmarks')) || [];
            userNotes = JSON.parse(localStorage.getItem('userNotes')) || {};
            updateBookmarksUI();
        }
    }
    
    await loadUserData();

    loginBtn.addEventListener('click', async () => {
        try {
            const { data: { user } } = await sbClient.auth.getUser();
            if (user) {
                await sbClient.auth.signOut();
                window.location.reload();
                return;
            }

            const email = emailInput.value.trim();
            if (!email) return alert("Введите Email");
            
            loginBtn.textContent = "...";
            const { error } = await sbClient.auth.signInWithOtp({ 
                email,
                options: { emailRedirectTo: 'https://sofiabilozerova.github.io/german-grammar-guide/' }
            });
            loginBtn.textContent = "Войти";
            
            if (error) throw error;
            alert("Ссылка для входа отправлена на почту!");
        } catch (err) {
            alert("Ошибка при входе: " + err.message);
            loginBtn.textContent = "Войти";
        }
    });

    async function saveUserData() {
        const { data: { user } } = await sbClient.auth.getUser();
        if (user) {
            await sbClient.from('user_data').upsert({ 
                user_id: user.id, 
                bookmarks: userBookmarks,
                notes: userNotes 
            });
        } else {
            localStorage.setItem('userBookmarks', JSON.stringify(userBookmarks));
            localStorage.setItem('userNotes', JSON.stringify(userNotes));
        }
    }


    // --- ИНТЕРФЕЙС И МЕНЮ ---
    const mobileToggle = document.getElementById('mobile-menu-toggle');
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    
    const toggleMenu = () => { sidebar.classList.toggle('mobile-open'); overlay.classList.toggle('active'); };
    if(mobileToggle) mobileToggle.addEventListener('click', toggleMenu);
    if(overlay) overlay.addEventListener('click', toggleMenu);

    document.querySelectorAll('.tree-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            btn.parentElement.classList.toggle('open');
        });
    });


    // --- ЗАГРУЗКА ГОТОВОГО HTML ---
    const mainContent = document.getElementById('main-content');

    async function loadHtmlFragment(filePath) {
        mainContent.innerHTML = '<div style="padding:40px; color:var(--ink-muted);">Загрузка контента...</div>';
        try {
            const response = await fetch(filePath);
            if (!response.ok) throw new Error(`HTTP Error ${response.status} (Файл ${filePath} не найден)`);
            const htmlText = await response.text();
            
            // Вставляем готовый HTML
            mainContent.innerHTML = htmlText;
            
            // Оживляем интерактив в загруженном контенте
            bindInPageInteractions();
            updateNavigationFooter();
            
        } catch (e) {
            mainContent.innerHTML = `
                <div style="padding: 24px; background: #FCE7F3; color: #BE185D; border: 1px solid #BE185D; border-radius: 8px; margin: 40px; font-size: 15px;">
                    <strong>Ошибка загрузки файла:</strong><br>${e.message}<br><br>
                    1. Убедись, что файл <code>${filePath}</code> существует.<br>
                    2. Если ты открыла сайт локально (file:///), браузер блокирует загрузку файлов. Запусти сайт через Live Server в VS Code или залей на GitHub Pages.
                </div>`;
            console.error(e);
        }
    }

    // --- БИНДИНГ СОБЫТИЙ ВНУТРИ КОНТЕНТА ---
    function bindInPageInteractions() {
        // Заполняем слоты для заметок сохраненными данными (если они есть)
        mainContent.querySelectorAll('.user-note-slot').forEach(slot => {
            const ruleId = slot.dataset.noteId;
            const textarea = slot.querySelector('textarea');
            if (textarea && userNotes[ruleId]) {
                textarea.value = userNotes[ruleId];
                
                // Если верстка уже содержит кнопки (а она содержит, раз это готовый HTML),
                // обновляем состояние: прячем кнопку "добавить", показываем текст
                const addBtn = slot.querySelector('.add-note-btn');
                let savedText = slot.querySelector('.saved-note-text');
                const editor = slot.querySelector('.note-editor');
                
                if (!savedText) {
                    savedText = document.createElement('div');
                    savedText.className = 'saved-note-text';
                    slot.insertBefore(savedText, editor || addBtn);
                }
                
                savedText.textContent = userNotes[ruleId];
                savedText.style.display = 'block';
                if (addBtn) addBtn.style.display = 'none';
                if (editor) editor.style.display = 'none';
            }
        });

        // Скролл по якорям (если есть оглавление на странице)
        mainContent.querySelectorAll('a[href^="#"]').forEach(anchor => {
            anchor.addEventListener('click', function (e) {
                e.preventDefault();
                const targetId = this.getAttribute('href').substring(1);
                const targetEl = document.getElementById(targetId);
                if (targetEl) window.scrollTo({ top: targetEl.offsetTop - 20, behavior: 'smooth' });
            });
        });

        // Закладки (⚑)
        mainContent.querySelectorAll('.bm-toggle').forEach(btn => {
            const ruleId = btn.dataset.bm;
            // Восстанавливаем состояние из базы
            if (userBookmarks.includes(ruleId)) {
                btn.classList.add('active');
            }

            btn.addEventListener('click', async (e) => {
                if (userBookmarks.includes(ruleId)) {
                    userBookmarks = userBookmarks.filter(id => id !== ruleId);
                    btn.classList.remove('active');
                } else {
                    userBookmarks.push(ruleId);
                    btn.classList.add('active');
                }
                updateBookmarksUI();
                await saveUserData();
            });
        });

        // Спойлеры
        mainContent.querySelectorAll('.spoiler').forEach(sp => {
            sp.addEventListener('click', () => sp.classList.toggle('revealed'));
        });

        // Личные заметки (открытие редактора и сохранение)
        mainContent.querySelectorAll('.user-note-slot').forEach(slot => {
            const ruleId = slot.dataset.noteId;
            const addBtn = slot.querySelector('.add-note-btn');
            const editor = slot.querySelector('.note-editor');
            const saveBtn = slot.querySelector('.save-note-btn');
            const textarea = slot.querySelector('textarea');
            // savedText может создаваться динамически, поэтому ищем при каждом клике

            if(addBtn) addBtn.addEventListener('click', () => {
                editor.style.display = 'block';
                addBtn.style.display = 'none';
                const savedText = slot.querySelector('.saved-note-text');
                if(savedText) savedText.style.display = 'none';
                textarea.focus();
            });

            // Делегирование для savedText, так как он может пересоздаваться
            slot.addEventListener('click', (e) => {
                if (e.target.classList.contains('saved-note-text')) {
                    editor.style.display = 'block';
                    if (addBtn) addBtn.style.display = 'none';
                    e.target.style.display = 'none';
                    textarea.focus();
                }
            });

            if(saveBtn) saveBtn.addEventListener('click', async () => {
                const text = textarea.value.trim();
                if (text) userNotes[ruleId] = text;
                else delete userNotes[ruleId];
                
                await saveUserData();
                showToast("Заметка сохранена");
                
                // Перерисовываем слот локально, чтобы не перезагружать всю страницу
                let newHtml = '';
                if (text) {
                    newHtml = `<div class="saved-note-text">${text}</div>
                               <button class="add-note-btn">✎ Редактировать</button>`;
                } else {
                    newHtml = `<button class="add-note-btn">+ Добавить заметку</button>`;
                }
                newHtml += `
                    <div class="note-editor" style="display:none; margin-top:8px;">
                        <textarea class="user-note-textarea" placeholder="Ваша заметка...">${text}</textarea>
                        <button class="save-note-btn">Сохранить</button>
                    </div>`;
                slot.innerHTML = newHtml;
                // Ребиндить внутренние кнопки (addBtn/saveBtn) придется заново, 
                // так как мы перезаписали innerHTML. Проще всего вызвать функцию еще раз для этого слота:
                // Но так как это сложно, лучше использовать изначальный HTML, а не пересоздавать:
                
                let savedText = slot.querySelector('.saved-note-text');
                if (!savedText && text) {
                     savedText = document.createElement('div');
                     savedText.className = 'saved-note-text';
                     slot.insertBefore(savedText, editor);
                }

                if (text) {
                     savedText.textContent = text;
                     savedText.style.display = 'block';
                     if (addBtn) {
                         addBtn.textContent = '✎ Редактировать';
                         addBtn.style.display = 'inline-block';
                     }
                } else {
                     if (savedText) savedText.style.display = 'none';
                     if (addBtn) {
                         addBtn.textContent = '+ Добавить заметку';
                         addBtn.style.display = 'inline-block';
                     }
                }
                editor.style.display = 'none';
            });
        });
    }

    function updateBookmarksUI() {
        const countSpan = document.getElementById('bm-count');
        if (countSpan) countSpan.textContent = userBookmarks.length;
        // Можно добавить логику для дерева, если нужно
    }

    function updateNavigationFooter() {
        const leaves = Array.from(document.querySelectorAll('.tree-leaf[data-file]'));
        const currentIndex = leaves.findIndex(l => l.classList.contains('active'));
        
        const prevBtn = document.getElementById('prev-page-btn');
        const nextBtn = document.getElementById('next-page-btn');

        if (currentIndex > 0 && prevBtn) {
            prevBtn.style.visibility = 'visible';
            prevBtn.textContent = `← Назад: ${leaves[currentIndex - 1].textContent.split('.')[1] || leaves[currentIndex - 1].textContent}`;
            prevBtn.onclick = () => leaves[currentIndex - 1].click();
        } else if (prevBtn) {
            prevBtn.style.visibility = 'hidden';
        }
        
        if (currentIndex < leaves.length - 1 && nextBtn) {
            nextBtn.style.visibility = 'visible';
            nextBtn.textContent = `Далее: ${leaves[currentIndex + 1].textContent.split('.')[1] || leaves[currentIndex + 1].textContent} →`;
            nextBtn.onclick = () => leaves[currentIndex + 1].click();
        } else if (nextBtn) {
            nextBtn.style.visibility = 'hidden';
        }
    }

    // Загрузка по клику в меню
    document.querySelectorAll('.tree-leaf[data-file]').forEach(leaf => {
        leaf.addEventListener('click', () => {
            document.querySelectorAll('.tree-leaf').forEach(l => l.classList.remove('active'));
            leaf.classList.add('active');
            if (window.innerWidth <= 1100) toggleMenu();
            
            const file = leaf.getAttribute('data-file');
            window.scrollTo({ top: 0, behavior: 'auto' });
            loadHtmlFragment(file);
        });
    });

    const initialFile = document.querySelector('.tree-leaf.active')?.getAttribute('data-file');
    if (initialFile) loadHtmlFragment(initialFile);


    // --- РЕЖИМ ПРОВЕРКИ ---
    const quizBtn = document.getElementById('btn-quiz-mode');
    if (quizBtn) {
        quizBtn.addEventListener('click', () => {
            quizBtn.classList.toggle('active-quiz');
            document.body.classList.toggle('quiz-mode');
            if (!document.body.classList.contains('quiz-mode')) {
                document.querySelectorAll('.peeked').forEach(el => el.classList.remove('peeked'));
            }
        });
    }

    mainContent.addEventListener('click', (e) => {
        if (document.body.classList.contains('quiz-mode') && e.target.tagName === 'SPAN' && e.target.className.includes('hl-')) {
            e.target.classList.toggle('peeked');
        }
    });

    // --- ПОИСК И УТИЛИТЫ ---
    const searchInput = document.getElementById('search-input');
    const searchClear = document.getElementById('search-clear');
    
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            const val = searchInput.value.toLowerCase();
            searchClear.style.display = val.length > 0 ? 'block' : 'none';
            const elements = mainContent.querySelectorAll('p, .ex-row, tr, h2, h3, h4, li');
            elements.forEach(el => {
                if (val === '') el.style.display = '';
                else el.style.display = el.textContent.toLowerCase().includes(val) ? '' : 'none';
            });
        });
        searchClear.addEventListener('click', () => {
            searchInput.value = '';
            searchInput.dispatchEvent(new Event('input'));
        });
    }

    const scrollTopBtn = document.getElementById('scroll-top');
    if (scrollTopBtn) {
        window.addEventListener('scroll', () => {
            if (window.scrollY > 300) scrollTopBtn.classList.add('visible');
            else scrollTopBtn.classList.remove('visible');
        });
        scrollTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    }

    function showToast(msg) {
        const toast = document.getElementById('toast-msg');
        if (toast) {
            toast.textContent = msg;
            toast.classList.add('show');
            setTimeout(() => toast.classList.remove('show'), 2500);
        }
    }
});
