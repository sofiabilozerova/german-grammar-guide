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
                // Явно указываем редирект, чтобы письмо возвращало на нужный сайт
                options: { emailRedirectTo: 'https://github.io' }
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


    // --- ПАРСЕР И ЗАГРУЗКА MARKDOWN ---
    const mainContent = document.getElementById('main-content');

    async function loadMarkdown(filePath) {
        mainContent.innerHTML = '<div style="padding:40px; color:var(--ink-muted);">Загрузка контента...</div>';
        try {
            const response = await fetch(filePath);
            if (!response.ok) throw new Error(`HTTP Error ${response.status} (Файл ${filePath} не найден)`);
            const mdText = await response.text();
            renderMarkdown(mdText);
            bindInPageInteractions();
            updateNavigationFooter();
        } catch (e) {
            mainContent.innerHTML = `<div style="padding: 24px; background: #FCE7F3; color: #BE185D; border: 1px solid #BE185D; border-radius: 8px; margin: 40px;"><strong>Ошибка:</strong><br>${e.message}</div>`;
        }
    }

    function renderMarkdown(mdText) {
        const rawHtml = marked.parse(mdText);
        const temp = document.createElement('div');
        temp.innerHTML = rawHtml;

        const newMain = document.createElement('div');
        
        // 1. Оформляем заголовок H1
        const h1 = temp.querySelector('h1');
        const headerWrap = document.createElement('header');
        headerWrap.className = 'chapter-header';
        
        if (h1) {
            headerWrap.appendChild(h1);
            const nextEl = h1.nextElementSibling;
            if (nextEl && nextEl.tagName === 'BLOCKQUOTE' && nextEl.textContent.includes('📌 Главное правило:')) {
                const lead = document.createElement('p');
                lead.className = 'chapter-lead';
                lead.innerHTML = nextEl.innerHTML.replace(/📌 Главное правило:\s*/, '<strong>Главное правило:</strong> ');
                nextEl.replaceWith(lead);
                headerWrap.appendChild(lead);
            }
        }
        newMain.appendChild(headerWrap);

        // 2. Генератор оглавления
        const headings = temp.querySelectorAll('h2, h3, h4');
        if (headings.length > 0) {
            const tocContainer = document.createElement('div');
            tocContainer.className = 'toc-in-page';
            tocContainer.innerHTML = '<strong style="display:block; margin-bottom:10px; font-size:14px; color:var(--ink-main); text-transform:uppercase;">Содержание раздела:</strong>';
            const tocList = document.createElement('ul');
            tocList.style.cssText = "list-style: none; margin: 0; padding: 0;";

            headings.forEach((h, index) => {
                if (h.tagName === 'H1') return;
                
                // Создаем уникальный ID на основе номера правила (напр. "1.1.1.")
                let match = h.textContent.match(/^([\d\.\(\)]+)/);
                let ruleId = match ? 'rule-' + match[1].replace(/[^0-9]/g, '-') : 'rule-' + index;
                h.id = ruleId + '-h'; 

                const li = document.createElement('li');
                li.style.marginBottom = '6px';
                const indent = h.tagName === 'H3' ? '16px' : (h.tagName === 'H4' ? '32px' : '0px');
                li.style.marginLeft = indent;
                li.innerHTML = `<a href="#${h.id}" style="color: var(--accent-blue); text-decoration: none; font-weight: 500;">${h.textContent}</a>`;
                tocList.appendChild(li);
            });
            tocContainer.appendChild(tocList);
            headerWrap.appendChild(tocContainer);
        }

        // 3. Разбивка на Rule Blocks (Двухколоночная сетка)
        let currentBlock = null;
        let currentContent = null;
        let currentMargin = null;
        let isFirstRule = true;

        Array.from(temp.children).forEach(el => {
            if (el.tagName === 'H1' || el.classList.contains('chapter-lead')) return;

            if (['H2', 'H3', 'H4'].includes(el.tagName)) {
                currentBlock = document.createElement('div');
                currentBlock.className = 'rule-block';
                currentContent = document.createElement('div');
                currentContent.className = 'rule-content';
                currentMargin = document.createElement('div');
                currentMargin.className = 'margin-col';

                // Добавляем закладку (⚑) перед текстом заголовка
                const ruleId = el.id.replace('-h', '');
                currentBlock.id = ruleId;
                
                const bmBtn = document.createElement('button');
                bmBtn.className = 'bm-toggle' + (userBookmarks.includes(ruleId) ? ' active' : '');
                bmBtn.dataset.bm = ruleId;
                bmBtn.innerHTML = '⚑';
                bmBtn.title = "В закладки";
                el.prepend(bmBtn);

                // Слот для личной заметки
                let noteHtml = `<div class="user-note-slot" data-note-id="${ruleId}">`;
                if (userNotes[ruleId]) {
                    noteHtml += `<div class="saved-note-text">${userNotes[ruleId]}</div>
                                 <button class="add-note-btn">✎ Редактировать</button>`;
                } else {
                    noteHtml += `<button class="add-note-btn">+ Добавить заметку</button>`;
                }
                noteHtml += `
                    <div class="note-editor" style="display:none; margin-top:8px;">
                        <textarea class="user-note-textarea" placeholder="Ваша заметка...">${userNotes[ruleId] || ''}</textarea>
                        <button class="save-note-btn">Сохранить</button>
                    </div>
                </div>`;
                
                // Демо-блок самопроверки для первого правила на странице
                if (isFirstRule) {
                    noteHtml = `
                        <div class="sidenote">
                            <span class="sidenote-title">Самопроверка (кликни)</span>
                            Неопределённый артикль во мн. числе? <br>
                            Ответ: <span class="spoiler">Нулевой артикль</span>
                        </div>
                    ` + noteHtml;
                    isFirstRule = false;
                }

                currentMargin.innerHTML = noteHtml;
                currentBlock.appendChild(currentContent);
                currentBlock.appendChild(currentMargin);
                newMain.appendChild(currentBlock);
                currentContent.appendChild(el);
            } else {
                if (currentContent) currentContent.appendChild(el);
                else newMain.appendChild(el);
            }
        });

        // 4. Плашки исключений
        newMain.querySelectorAll('blockquote').forEach(bq => {
            if (bq.textContent.includes('⚠️ Важно') || bq.textContent.includes('Исключения:')) {
                const exc = document.createElement('div');
                exc.className = 'exception-box';
                let text = bq.innerHTML.replace(/.*?Исключения:\s*/, '').replace(/⚠️ Важно \/ Исключения:/, '');
                exc.innerHTML = `<span class="exception-label">Но:</span> ${text}`;
                bq.replaceWith(exc);
            }
        });

        // 5. Двухколоночные примеры
        newMain.querySelectorAll('ul, ol').forEach(list => {
            let hasExamples = false;
            Array.from(list.children).forEach(li => {
                if (li.textContent.includes(' — ') && li.querySelector('strong')) hasExamples = true;
            });

            if (hasExamples) {
                const card = document.createElement('div');
                card.className = 'examples-card';
                Array.from(list.children).forEach(li => {
                    const parts = li.innerHTML.split(' — ');
                    if (parts.length >= 2) {
                        const row = document.createElement('div');
                        row.className = 'ex-row';
                        row.innerHTML = `<span class="de-phrase">${parts[0]}</span><span class="ru-trans">${parts.slice(1).join(' — ')}</span>`;
                        card.appendChild(row);
                    } else {
                        card.appendChild(li);
                    }
                });
                list.replaceWith(card);
            }
        });

        // Неразрывные пробелы для тире в таблицах
        newMain.querySelectorAll('table').forEach(table => {
            table.classList.add('grammar-table');
            table.querySelectorAll('td').forEach(td => {
                td.innerHTML = td.innerHTML.replace(/ — /g, '&nbsp;&mdash;&nbsp;');
            });
        });

        // Цветовые маркеры артиклей
        const genderMap = {
            'der': 'hl-der', 'des': 'hl-der', 'dem': 'hl-der', 'den': 'hl-der',
            'die': 'hl-die', 'das': 'hl-das',
            'ein': 'hl-amb', 'eine': 'hl-amb', 'einem': 'hl-amb', 'einen': 'hl-amb', 'einer': 'hl-amb', 'eines': 'hl-amb'
        };
        newMain.querySelectorAll('strong').forEach(el => {
            const word = el.textContent.trim();
            if (genderMap[word]) {
                const span = document.createElement('span');
                span.className = genderMap[word];
                span.textContent = word;
                el.replaceWith(span);
            }
        });

        // Нижняя навигация
        const footer = document.createElement('div');
        footer.className = 'page-footer';
        footer.innerHTML = `
            <button class="nav-btn" id="prev-page-btn" style="visibility:hidden;">← Назад</button>
            <button class="nav-btn" id="next-page-btn" style="visibility:hidden;">Далее →</button>
        `;
        newMain.appendChild(footer);

        mainContent.innerHTML = '';
        mainContent.appendChild(newMain);
    }

    // --- БИНДИНГ СОБЫТИЙ ВНУТРИ КОНТЕНТА ---
    function bindInPageInteractions() {
        // Скролл по якорям
        mainContent.querySelectorAll('.toc-in-page a').forEach(anchor => {
            anchor.addEventListener('click', function (e) {
                e.preventDefault();
                const targetId = this.getAttribute('href').substring(1);
                const targetEl = document.getElementById(targetId);
                if (targetEl) window.scrollTo({ top: targetEl.offsetTop - 20, behavior: 'smooth' });
            });
        });

        // Закладки (⚑)
        mainContent.querySelectorAll('.bm-toggle').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const ruleId = e.target.dataset.bm;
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
            const savedText = slot.querySelector('.saved-note-text');

            if(addBtn) addBtn.addEventListener('click', () => {
                editor.style.display = 'block';
                addBtn.style.display = 'none';
                if(savedText) savedText.style.display = 'none';
                textarea.focus();
            });

            if(savedText) savedText.addEventListener('click', () => {
                editor.style.display = 'block';
                addBtn.style.display = 'none';
                savedText.style.display = 'none';
                textarea.focus();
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
                bindInPageInteractions(); // Ребиндим события для этого слота
            });
        });
    }

    function updateBookmarksUI() {
        const countSpan = document.getElementById('bm-count');
        if (countSpan) countSpan.textContent = userBookmarks.length;

        // Восстанавливаем подсветку закладок в левом меню (если правило было добавлено)
        // Для этого ищем все .tree-leaf и если их data-file соответствует открытому,
        // мы можем помечать родительский .tree-chapter классом has-bookmark. 
        // Сейчас упрощенно: обновляем счетчик.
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
        }
        
        if (currentIndex < leaves.length - 1 && nextBtn) {
            nextBtn.style.visibility = 'visible';
            nextBtn.textContent = `Далее: ${leaves[currentIndex + 1].textContent.split('.')[1] || leaves[currentIndex + 1].textContent} →`;
            nextBtn.onclick = () => leaves[currentIndex + 1].click();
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
            loadMarkdown(file);
        });
    });

    const initialFile = document.querySelector('.tree-leaf.active')?.getAttribute('data-file');
    if (initialFile) loadMarkdown(initialFile);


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
