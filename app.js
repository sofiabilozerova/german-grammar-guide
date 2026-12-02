// 1. Инициализация Supabase (без /rest/v1/ на конце)
const supabaseUrl = 'https://qzejybxmmtfwwrncimra.supabase.co';
const supabaseKey = 'sb_publishable_bnooAdpWFMMj14Vt-4m7_g_SSnnsXKZ';
const supabase = window.supabase.createClient(supabaseUrl, supabaseKey);

document.addEventListener('DOMContentLoaded', () => {

  // --- ЛОГИКА ИНТЕРФЕЙСА ---

  // Режим самопроверки
  const checkModeToggle = document.getElementById('checkModeToggle');
  const deWords = document.querySelectorAll('.de-word[class*="gender-"]');

  checkModeToggle.addEventListener('change', (e) => {
    document.body.classList.toggle('check-mode', e.target.checked);
    if (!e.target.checked) {
      deWords.forEach(word => word.classList.remove('revealed'));
    }
  });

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
    sidebar.classList.toggle('open');
    overlay.classList.toggle('active');
  }

  menuToggle.addEventListener('click', toggleMenu);
  overlay.addEventListener('click', toggleMenu);


  // --- ЛОГИКА SUPABASE (АВТОРИЗАЦИЯ И ЗАМЕТКИ) ---

  const loginBtn = document.getElementById('loginBtn');
  const emailInput = document.getElementById('emailInput');

  // Обработка клика по кнопке "Войти"
  loginBtn.addEventListener('click', async () => {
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

  // Обработка клика по кнопке "Сохранить заметку"
  const saveNoteBtn = document.getElementById('saveNoteBtn_1_1');
  const noteInput = document.getElementById('noteInput_1_1');

  saveNoteBtn.addEventListener('click', async () => {
    const ruleId = saveNoteBtn.getAttribute('data-rule'); // Получаем ID правила ("1_1")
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

});
