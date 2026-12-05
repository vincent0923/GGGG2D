(function () {
  // 1. Register Service Worker
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
    });
  }

  // 2. Disable context menu for native touch/mouse game feel
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // 3. Keep screen awake during gameplay
  let wakeLock = null;
  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
    } catch (_) {}
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestWakeLock();
  });
  window.addEventListener('pointerdown', requestWakeLock, { once: true });

  // 4. Lock landscape orientation when running as installed app / fullscreen
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true;

  function tryLockLandscape() {
    try {
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } catch (_) {}
  }
  if (isStandalone) {
    window.addEventListener('pointerdown', tryLockLandscape, { once: true });
  }

  // 5. Install prompt UI (Web Install API -> beforeinstallprompt -> iOS Safari guide)
  function initInstallBanner() {
    if (isStandalone) return;
    try {
      if (sessionStorage.getItem('gggg2d_pwa_dismissed') === '1') return;
    } catch (_) {}

    const bar = document.createElement('div');
    bar.id = 'pwa-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Install app');
    bar.innerHTML =
      '<span id="pwa-msg">安装到桌面获得全屏原生体验</span>' +
      '<button id="pwa-install-btn" type="button">安装 App</button>' +
      '<button id="pwa-close-btn" type="button" aria-label="Close">×</button>';
    document.body.appendChild(bar);

    const msg = bar.querySelector('#pwa-msg');
    const installBtn = bar.querySelector('#pwa-install-btn');
    const closeBtn = bar.querySelector('#pwa-close-btn');
    let deferredPrompt = null;

    closeBtn.addEventListener('click', () => {
      bar.classList.remove('visible');
      try { sessionStorage.setItem('gggg2d_pwa_dismissed', '1'); } catch (_) {}
    });

    if (typeof navigator.install === 'function') {
      bar.classList.add('visible');
      installBtn.addEventListener('click', async () => {
        try {
          await navigator.install();
          bar.classList.remove('visible');
        } catch (_) {}
      });
    } else {
      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        bar.classList.add('visible');
      });

      installBtn.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
        bar.classList.remove('visible');
      });

      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
      if (isIOS) {
        msg.textContent = 'Safari 点击底部分享 ↗ →「添加到主屏幕」';
        installBtn.style.display = 'none';
        bar.classList.add('visible');
      }
    }

    window.addEventListener('appinstalled', () => {
      bar.classList.remove('visible');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initInstallBanner);
  } else {
    initInstallBanner();
  }
})();
