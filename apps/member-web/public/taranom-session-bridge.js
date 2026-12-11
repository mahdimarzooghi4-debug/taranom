(() => {
  const csrf = async () => {
    const response = await fetch('/auth/csrf', {
      method: 'GET', credentials: 'same-origin', cache: 'no-store',
      redirect: 'error', headers: { Accept: 'application/json' }
    });
    if (!response.ok) throw new Error('امنیت درخواست در دسترس نیست.');
    const body = await response.json();
    if (!body || typeof body.requestToken !== 'string' || !body.requestToken.trim())
      throw new Error('توکن امنیتی پاسخ معتبر نیست.');
    return body.requestToken;
  };
  const existing = window.taranomSession || {};
  window.taranomSession = Object.freeze({
    ...existing, useCookieSession: true, getCsrfToken: csrf,
    beginSignIn: () => {
      const returnUrl = window.location.pathname + window.location.search + window.location.hash;
      window.location.assign('/auth/login?returnUrl=' + encodeURIComponent(returnUrl));
    }
  });
})();