// 1. Инициализация Supabase
const supabaseUrl = 'https://qzejybxmmtfwwrncimra.supabase.co';
const supabaseKey = 'sb_publishable_bnooAdpWFMMj14Vt-4m7_g_SSnnsXKZ';
const supabase = window.supabase.createClient(supabaseUrl, supabaseKey);

document.addEventListener('DOMContentLoaded', async () => {

    // --- АВТОРИЗАЦИЯ ---
    const loginBtn = document.getElementById('sb-login');
    const emailInput = document.getElementById('sb-email');
    const statusText = document.getElementById('sb-status');

    // Проверяем статус при загрузке
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
        statusText.textContent = "Синхронизация включена (Онлайн)";
        statusText.style.display = "block";
        loginBtn.textContent = "Выйти";
        emailInput.style.display = "none";
    }

    loginBtn.addEventListener('click', async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
            await supabase.auth.signOut();
            window.location.reload();
            return;
        }

        const email = emailInput.value.trim();
        if (!email) return alert("Введите Email");
        
        loginBtn.textContent = "...";
        const { error } = await supabase.auth.signInWithOtp({ email });
        loginBtn.textContent = "Войти";
        
        if (error) alert("Ошибка: " + error.message);
        else alert("Ссылка для входа отправлена на почту!");
    });


    // --- ИНТЕРФЕЙС И МЕНЮ ---
    const mobileToggle = document.getElementById('mobile-menu-toggle');
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    const toggleMenu = () => { sidebar.classList.toggle('mobile-open'); overlay.classList.toggle('active'); };
    if(mobileToggle) mobileToggle.addEventListener('click', toggleMenu);
    if(overlay) overlay.addEventListener('click', toggleMenu);

    // Раскрытие папок в дереве
    document.querySelectorAll('.tree-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            btn.parentElement.classList.toggle('open');
        });
    });


    // --- ПАРСЕР И ЗАГРУЗКА MARKDOWN ---
    const mainContent = document.getElementById('main-content');

    async function loadMarkdown(filePath) {
        mainContent.innerHTML = '<div style="padding:40px">Загрузка...</div>';
        try {
            const response = await fetch(filePath);
            if (!response.ok) throw new Error('Файл не найден');
            const mdText = await response.text();
            renderMarkdown(mdText);
        } catch (e) {
            mainContent.innerHTML = `<div style="padding:40px; color:red;">Ошибка загрузки ${filePath}<br>Если вы открыли файл локально (file://), браузер блокирует загрузку файлов. Обязательно запустите сайт через GitHub Pages.</div>`;
        }
    }

    function renderMarkdown(mdText) {
        // Конвертируем базовый MD в HTML через библиотеку
        const rawHtml = marked.parse(mdText);
        
        // Создаем временный контейнер для трансформаций DOM
        const temp = document.createElement('div');
        temp.innerHTML = rawHtml;

        // 1. Оформляем заголовок H1
        const h1 = temp.querySelector('h1');
        if (h1) {
            const headerWrap = document.createElement('header');
            headerWrap.className = 'chapter-header';
            headerWrap.appendChild(h1);
            
            // Ищем цитату "📌 Главное правило" сразу после h1
            const nextEl = headerWrap.nextElementSibling;
            if (nextEl && nextEl.tagName === 'BLOCKQUOTE' && nextEl.textContent.includes('📌 Главное правило:')) {
                const lead = document.createElement('p');
                lead.className = 'chapter-lead';
                lead.innerHTML = nextEl.innerHTML.replace('📌 Главное правило:', '<strong>Главное правило:</strong>');
                nextEl.replaceWith(lead);
                headerWrap.appendChild(lead);
            }
            temp.insertBefore(headerWrap, temp.firstChild);
        }

        // 2. Исключения (Превращаем цитаты с текстом "⚠️ Важно" в красивые плашки)
        temp.querySelectorAll('blockquote').forEach(bq => {
            if (bq.textContent.includes('⚠️ Важно') || bq.textContent.includes('Исключения:')) {
                const exc = document.createElement('div');
                exc.className = 'exception-box';
                exc.innerHTML = `<span class="exception-label">ИСКЛЮЧЕНИЯ:</span> ` + 
                                bq.innerHTML.replace(/.*?Исключения:\s*/, '').replace(/⚠️ Важно \/ Исключения:/, '');
                bq.replaceWith(exc);
            }
        });

        // 3. Таблицы
        temp.querySelectorAll('table').forEach(table => {
            table.classList.add('grammar-table');
        });

        // 4. Двухколоночные примеры (поиск списков, содержащих тире " — ")
        temp.querySelectorAll('ul, ol').forEach(list => {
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
                        // Левая часть немецкий, правая перевод
                        row.innerHTML = `<span class="de-phrase">${parts[0]}</span><span class="ru-trans">${parts.slice(1).join(' — ')}</span>`;
                        card.appendChild(row);
                    } else {
                        card.appendChild(li); // Оставляем как есть, если нет тире
                    }
                });
                list.replaceWith(card);
            }
        });

        // 5. Цветовая подсветка артиклей в тексте
        const genderMap = {
            'der': 'hl-der', 'des': 'hl-der', 'dem': 'hl-der', 'den': 'hl-der',
            'die': 'hl-die', 'das': 'hl-das',
            'ein': 'hl-amb', 'eine': 'hl-amb', 'einem': 'hl-amb', 'einen': 'hl-amb', 'einer': 'hl-amb', 'eines': 'hl-amb'
        };
        
        temp.querySelectorAll('strong').forEach(el => {
            const word = el.textContent.trim();
            if (genderMap[word]) {
                const span = document.createElement('span');
                span.className = genderMap[word];
                span.textContent = word;
                el.replaceWith(span);
            }
        });

        // Вставляем итоговый результат на страницу
        mainContent.innerHTML = '';
        mainContent.appendChild(temp);
    }

    // Привязка кликов в меню к загрузке файлов
    document.querySelectorAll('.tree-leaf').forEach(leaf => {
        leaf.addEventListener('click', () => {
            document.querySelectorAll('.tree-leaf').forEach(l => l.classList.remove('active'));
            leaf.classList.add('active');
            if (window.innerWidth <= 1100) toggleMenu(); // Закрываем меню на мобильных
            
            const file = leaf.getAttribute('data-file');
            if (file) loadMarkdown(file);
        });
    });

    // Загружаем первый файл по умолчанию 
    const initialFile = document.querySelector('.tree-leaf.active')?.getAttribute('data-file');
    if (initialFile) loadMarkdown(initialFile);


    // --- РЕЖИМ ПРОВЕРКИ ---
    const quizBtn = document.getElementById('btn-quiz-mode');
    quizBtn.addEventListener('click', () => {
        quizBtn.classList.toggle('active-quiz');
        document.body.classList.toggle('quiz-mode');
        
        // Сброс открытых слов при выключении
        if (!document.body.classList.contains('quiz-mode')) {
            document.querySelectorAll('.peeked').forEach(el => el.classList.remove('peeked'));
        }
    });

    // Делегирование событий для клика по скрытым словам
    mainContent.addEventListener('click', (e) => {
        if (document.body.classList.contains('quiz-mode') && e.target.tagName === 'SPAN' && e.target.className.includes('hl-')) {
            e.target.classList.toggle('peeked');
        }
    });


    // --- ПОИСК ---
    const searchInput = document.getElementById('search-input');
    const searchClear = document.getElementById('search-clear');
    
    searchInput.addEventListener('input', () => {
        const val = searchInput.value.toLowerCase();
        searchClear.style.display = val.length > 0 ? 'block' : 'none';
        
        // Живой поиск по тексту на странице
        const elements = mainContent.querySelectorAll('p, .ex-row, tr, h2, h3, li');
        elements.forEach(el => {
            if (val === '') {
                el.style.display = '';
            } else {
                const text = el.textContent.toLowerCase();
                el.style.display = text.includes(val) ? '' : 'none';
            }
        });
    });

    searchClear.addEventListener('click', () => {
        searchInput.value = '';
        searchInput.dispatchEvent(new Event('input'));
    });


    // --- КНОПКА НАВЕРХ ---
    const scrollTopBtn = document.getElementById('scroll-top');
    window.addEventListener('scroll', () => {
        if (window.scrollY > 300) scrollTopBtn.classList.add('visible');
        else scrollTopBtn.classList.remove('visible');
    });
    scrollTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
});
