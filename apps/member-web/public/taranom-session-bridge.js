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
  const beginSignIn = () => {
    const returnUrl = window.location.pathname + window.location.search + window.location.hash;
    window.location.assign('/auth/login?returnUrl=' + encodeURIComponent(returnUrl));
  };
  // Do not advertise cookie mode unless the same-origin API confirms that
  // its antiforgery endpoint is enabled. Missing hosting stays fail-closed.
  void csrf().then(() => {
    window.taranomSession = Object.freeze({
      ...existing, useCookieSession: true, getCsrfToken: csrf, beginSignIn
    });
    window.dispatchEvent(new Event('taranom:session-host-ready'));
  }).catch(() => {
    if (existing.getAccessToken) {
      window.taranomSession = existing;
      return;
    }
    window.taranomSession = undefined;
  });
})();