interface DeferredInstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
}

export function initializePwa(): void {
  const installButton = document.querySelector<HTMLButtonElement>(
    '#install-app-button',
  );
  let deferredPrompt: DeferredInstallPrompt | null = null;

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;

  if (installButton) {
    installButton.hidden = true;

    window.addEventListener('beforeinstallprompt', (event: Event) => {
      event.preventDefault();
      deferredPrompt = event as DeferredInstallPrompt;
      installButton.hidden = isStandalone;
    });

    installButton.addEventListener('click', async () => {
      if (!deferredPrompt) return;

      const promptEvent = deferredPrompt;
      deferredPrompt = null;
      installButton.disabled = true;

      try {
        await promptEvent.prompt();
        await promptEvent.userChoice;
      } catch (error) {
        console.warn('The install prompt could not be opened.', error);
      } finally {
        installButton.disabled = false;
        installButton.hidden = true;
      }
    });

    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      installButton.hidden = true;
    });
  }

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    const registerServiceWorker = (): void => {
      const appBase = new URL('./', document.baseURI);
      const workerUrl = new URL('sw.js', appBase);

      void navigator.serviceWorker
        .register(workerUrl, { scope: appBase.pathname })
        .catch((error: unknown) => {
          console.warn('Service worker registration failed.', error);
        });
    };

    if (document.readyState === 'complete') {
      registerServiceWorker();
    } else {
      window.addEventListener('load', registerServiceWorker, { once: true });
    }
  }
}
