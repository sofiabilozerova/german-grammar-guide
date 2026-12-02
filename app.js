// 1. Инициализация Supabase (без /rest/v1/ на конце)
const supabaseUrl = 'https://qzejybxmmtfwwrncimra.supabase.co';
const supabaseKey = 'sb_publishable_bnooAdpWFMMj14Vt-4m7_g_SSnnsXKZ';
const supabase = window.supabase.createClient(supabaseUrl, supabaseKey);

document.addEventListener('DOMContentLoaded', async () => {

  // --- ЛОГИКА ИНТЕРФЕЙСА ---

  // Режим самопроверки
  const checkModeToggle = document.getElementById('checkModeToggle');
  const deWords = document.querySelectorAll('.de-word[class*="gender-"]');

  if(checkModeToggle) {
      checkModeToggle.addEventListener('change', (e) => {
        document.body.classList.toggle('check-mode', e.target.checked);
        if (!e.target.checked) {
          deWords.forEach(word => word.classList.remove('revealed'));
        }
      });
  }

  deWords.forEach(word => {
    word.addEventListener('click', function() {
      if (document.body.classList.contains('check-mode')) {
        this.classList.toggle('revealed');
      }
    });
  });

  // Мобильное меню
  const menuToggle = document.getElementById('menuToggle');
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('overlay');

  function toggleMenu() {
    if(sidebar) sidebar.classList.toggle('open');
    if(overlay) overlay.classList.toggle('active');
  }

  if(menuToggle) menuToggle.addEventListener('click', toggleMenu);
  if(overlay) overlay.addEventListener('click', toggleMenu);


  // --- ЛОГИКА SUPABASE (АВТОРИЗАЦИЯ И ЗАМЕТКИ) ---

  const loginBtn = document.getElementById('loginBtn');
  const emailInput = document.getElementById('emailInput');
  const authStatus = document.getElementById('authStatus');

  // Проверка текущего статуса пользователя при загрузке
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
      if(authStatus) authStatus.textContent = "Синхронизация включена";
      if(loginBtn) loginBtn.textContent = "Выйти";
      if(emailInput) emailInput.style.display = 'none'; // Скрываем поле ввода, если вошли
  }

  // Обработка клика по кнопке "Войти / Выйти"
  if (loginBtn) {
      loginBtn.addEventListener('click', async () => {
        const { data: { user } } = await supabase.auth.getUser();
        
        // Если пользователь уже авторизован - делаем логаут
        if (user) {
            await supabase.auth.signOut();
            window.location.reload();
            return;
        }

        // Иначе - пытаемся авторизовать
        const email = emailInput.value.trim();
        if (!email) {
          alert("Пожалуйста, введите ваш Email");
          return;
        }
        
        const { data, error } = await supabase.auth.signInWithOtp({ email });
        if (error) {
          console.error("Ошибка входа:", error);
          alert("Ошибка при входе: " + error.message);
        } else {
          alert("Ссылка для входа отправлена на почту!");
        }
      });
  }

  // Обработка клика по кнопке "Сохранить заметку"
  const saveNoteBtn = document.getElementById('saveNoteBtn_1_1');
  const noteInput = document.getElementById('noteInput_1_1');

  if (saveNoteBtn && noteInput) {
      // Загрузка локальной заметки при старте, если есть
      const ruleId = saveNoteBtn.getAttribute('data-rule');
      const savedLocalNote = localStorage.getItem(`note_${ruleId}`);
      if (savedLocalNote) {
          noteInput.value = savedLocalNote;
      }

      saveNoteBtn.addEventListener('click', async () => {
        const ruleId = saveNoteBtn.getAttribute('data-rule'); 
        const noteText = noteInput.value;

        const { data: { user } } = await supabase.auth.getUser();
        
        if (!user) {
          // Сохраняем локально, если нет аккаунта
          localStorage.setItem(`note_${ruleId}`, noteText);
          alert("Сохранено локально в браузере (вы не вошли в аккаунт).");
          return;
        }

        // Сохраняем в облако
        const { error } = await supabase
          .from('user_data')
          .upsert({ 
            user_id: user.id, 
            notes: { [ruleId]: noteText } 
          });
          
        if (error) {
          console.error("Ошибка сохранения:", error);
          alert("Не удалось сохранить в облако.");
        } else {
          alert("Заметка сохранена и синхронизирована!");
        }
      });
  }

});
