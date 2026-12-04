function telegram() {
  return window.Telegram?.WebApp;
}

async function waitForWebApp() {
  const webApp = telegram();
  if (!webApp) {
    const sdk = document.querySelector('script[src*="telegram-web-app"]');
    await new Promise(resolve => {
      sdk?.addEventListener('load', resolve, { once: true });
      sdk?.addEventListener('error', resolve, { once: true });
      setTimeout(resolve, 1200);
    });
  }
  return telegram();
}

function showWebApp(webApp) {
  webApp.ready();
  webApp.expand();
  if (webApp.isVersionAtLeast?.('6.1')) {
    webApp.setHeaderColor('#f7f5f0');
    webApp.setBackgroundColor('#f7f5f0');
  }
}

export async function openTelegramDemo() {
  const webApp = await waitForWebApp();
  if (webApp) showWebApp(webApp);
}

export async function connectTelegram() {
  const webApp = await waitForWebApp();
  if (!webApp?.initData) return null;
  showWebApp(webApp);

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
