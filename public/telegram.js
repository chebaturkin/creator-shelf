function telegram() {
  return window.Telegram?.WebApp;
}

export async function connectTelegram() {
  let webApp = telegram();
  if (!webApp?.initData && /tgWebAppData/.test(location.hash)) {
    const sdk = document.querySelector('script[src*="telegram-web-app"]');
    await new Promise(resolve => {
      sdk?.addEventListener('load', resolve, { once: true });
      sdk?.addEventListener('error', resolve, { once: true });
      setTimeout(resolve, 1200);
    });
    webApp = telegram();
  }
  if (!webApp?.initData) return null;
  webApp.ready();
  webApp.expand();
  if (webApp.isVersionAtLeast?.('6.1')) {
    webApp.setHeaderColor('#f5f0e9');
    webApp.setBackgroundColor('#f5f0e9');
  }

  async function call(action, data = {}) {
    const response = await fetch(new URL('./api/action', document.baseURI), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: webApp.initData, action, data }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? 'Действие не сохранилось');
    return body;
  }

  const initial = await call('load');
  return {
    ...initial,
    call,
    selectionFeedback() {
      webApp.HapticFeedback?.selectionChanged();
    },
    send(url) {
      webApp.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(url));
    },
  };
}
