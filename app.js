// 1. Инициализация Supabase
const supabaseUrl = 'https://qzejybxmmtfwwrncimra.supabase.co';
const supabaseKey = 'sb_publishable_bnooAdpWFMMj14Vt-4m7_g_SSnnsXKZ';
const supabase = window.supabase.createClient(supabaseUrl, supabaseKey);

document.addEventListener('DOMContentLoaded', async () => {

    // --- АВТОРИЗАЦИЯ (с защитой от сбоев сети) ---
    const loginBtn = document.getElementById('sb-login');
    const emailInput = document.getElementById('sb-email');
    const statusText = document.getElementById('sb-status');

    try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
            statusText.textContent = "Синхронизация включена";
            statusText.style.display = "block";
            loginBtn.textContent = "Выйти";
            emailInput.style.display = "none";
        }
    } catch (err) {
        console.warn("Ошибка подключения к Supabase:", err);
        statusText.textContent = "Облако недоступно (вы оффлайн)";
        statusText.style.display = "block";
        loginBtn.disabled = true;
    }

    loginBtn.addEventListener('click', async () => {
        try {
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
            
            if (error) throw error;
            alert("Ссылка для входа отправлена на почту!");
        } catch (err) {
            alert("Ошибка при входе: " + err.message);
            loginBtn.textContent = "Войти";
        }
    });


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
        } catch (e) {
            mainContent.innerHTML = `
                <div style="padding: 24px; background: #FCE7F3; color: #BE185D; border: 1px solid #BE185D; border-radius: 8px; margin: 40px; font-size: 15px;">
                    <strong>Ошибка загрузки файла:</strong><br>${e.message}<br><br>
                    1. Убедись, что файл <code>${filePath}</code> действительно существует.<br>
                    2. Если ты открыла сайт двойным кликом (адрес начинается на <code>file:///</code>), браузер блокирует загрузку файлов в целях безопасности. Запусти сайт через Live Server в VS Code или залей на GitHub Pages.
                </div>`;
            console.error(e);
        }
    }

    function renderMarkdown(mdText) {
        const rawHtml = marked.parse(mdText);
        const temp = document.createElement('div');
        temp.innerHTML = rawHtml;

        // 1. Оформляем заголовок H1
        const h1 = temp.querySelector('h1');
        if (h1) {
            const headerWrap = document.createElement('header');
            headerWrap.className = 'chapter-header';
            headerWrap.appendChild(h1);
            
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

        // 2. Генератор внутреннего оглавления (Якоря для страницы)
        const headings = temp.querySelectorAll('h2, h3, h4');
        if (headings.length > 0) {
            const tocContainer = document.createElement('div');
            // Inline стили для блока содержания, чтобы не трогать style.css
            tocContainer.style.cssText = "background: var(--bg-sidebar); padding: 16px 20px; border-radius: 8px; margin-bottom: 32px; border: 1px solid var(--rule-light); font-size: 14px;";
            tocContainer.innerHTML = '<strong style="display:block; margin-bottom:10px; font-size:14px; color:var(--ink-main); text-transform:uppercase;">Содержание раздела:</strong>';
            
            const tocList = document.createElement('ul');
            tocList.style.cssText = "list-style: none; margin: 0; padding: 0;";

            headings.forEach((h, index) => {
                if (h.tagName === 'H1') return;
                
                const id = h.id || `section-anchor-${index}`;
                h.id = id; 
                
                const li = document.createElement('li');
                li.style.marginBottom = '6px';
                
                // Лесенка отступов для H2, H3, H4
                const indent = h.tagName === 'H3' ? '16px' : (h.tagName === 'H4' ? '32px' : '0px');
                li.style.marginLeft = indent;
                
                li.innerHTML = `<a href="#${id}" style="color: var(--accent-blue); text-decoration: none; font-weight: 500;">${h.textContent}</a>`;
                tocList.appendChild(li);
            });
            
            tocContainer.appendChild(tocList);
            const refH1 = temp.querySelector('.chapter-header');
            if (refH1) {
                refH1.after(tocContainer);
            } else {
                temp.prepend(tocContainer);
            }
        }

        // 3. Исключения (blockquote с текстом "⚠️ Важно")
        temp.querySelectorAll('blockquote').forEach(bq => {
            if (bq.textContent.includes('⚠️ Важно') || bq.textContent.includes('Исключения:')) {
                const exc = document.createElement('div');
                exc.className = 'exception-box';
                exc.innerHTML = `<span class="exception-label">ИСКЛЮЧЕНИЯ:</span> ` + 
                                bq.innerHTML.replace(/.*?Исключения:\s*/, '').replace(/⚠️ Важно \/ Исключения:/, '');
                bq.replaceWith(exc);
            }
        });

        // 4. Таблицы
        temp.querySelectorAll('table').forEach(table => {
            table.classList.add('grammar-table');
        });

        // 5. Двухколоночные примеры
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
                        row.innerHTML = `<span class="de-phrase">${parts[0]}</span><span class="ru-trans">${parts.slice(1).join(' — ')}</span>`;
                        card.appendChild(row);
                    } else {
                        card.appendChild(li);
                    }
                });
                list.replaceWith(card);
            }
        });

        // 6. Цветовая подсветка артиклей в тексте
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

        mainContent.innerHTML = '';
        mainContent.appendChild(temp);

        // Плавный скролл для свежесгенерированных якорей
        mainContent.querySelectorAll('a[href^="#"]').forEach(anchor => {
            anchor.addEventListener('click', function (e) {
                e.preventDefault();
                const targetId = this.getAttribute('href').substring(1);
                const targetEl = document.getElementById(targetId);
                if (targetEl) {
                    window.scrollTo({
                        top: targetEl.offsetTop - 20,
                        behavior: 'smooth'
                    });
                }
            });
        });
    }

    // Привязка загрузки файлов к кликам по меню
    document.querySelectorAll('.tree-leaf').forEach(leaf => {
        leaf.addEventListener('click', () => {
            document.querySelectorAll('.tree-leaf').forEach(l => l.classList.remove('active'));
            leaf.classList.add('active');
            if (window.innerWidth <= 1100) toggleMenu();
            
            const file = leaf.getAttribute('data-file');
            if (file) {
                window.scrollTo({ top: 0, behavior: 'auto' });
                loadMarkdown(file);
            }
        });
    });

    // Загружаем первый раздел по умолчанию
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


    // --- ПОИСК ---
    const searchInput = document.getElementById('search-input');
    const searchClear = document.getElementById('search-clear');
    
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            const val = searchInput.value.toLowerCase();
            searchClear.style.display = val.length > 0 ? 'block' : 'none';
            
            const elements = mainContent.querySelectorAll('p, .ex-row, tr, h2, h3, h4, li');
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
    }

    // --- КНОПКА НАВЕРХ ---
    const scrollTopBtn = document.getElementById('scroll-top');
    if (scrollTopBtn) {
        window.addEventListener('scroll', () => {
            if (window.scrollY > 300) scrollTopBtn.classList.add('visible');
            else scrollTopBtn.classList.remove('visible');
        });
        scrollTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    }
});
