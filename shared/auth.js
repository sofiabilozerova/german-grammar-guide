(function () {
  const SESSION_KEY = 'grammatik_session';

  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.token && parsed.user ? parsed : null;
    } catch {
      return null;
    }
  }

  function setSession(session) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem('userBookmarks');
    localStorage.removeItem('userNotes');
  }

  async function apiFetch(path, options = {}) {
    const session = getSession();
    const headers = {
      'Content-Type': 'application/json',
      ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}),
      ...(options.headers || {})
    };

    const res = await fetch(path, { ...options, headers });

    if (res.status === 401 && session?.token) {
      clearSession();
    }
    return res;
  }

  async function login(loginName, password) {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: loginName, password })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Не удалось войти.');
    }

    const session = { token: data.token, user: data.user };
    setSession(session);
    return session;
  }

  function getLoginUrl(nextPath) {
    const target = nextPath || (window.location.pathname + window.location.search);
    return `/login.html?next=${encodeURIComponent(target)}`;
  }

  window.GrammatikAuth = {
    getSession,
    setSession,
    clearSession,
    apiFetch,
    login,
    getLoginUrl
  };
})();
