(function () {
  const APP_VERSION = '50';
  let swReg = null;
  let reloading = false;

  // 1. Register Service Worker with updateViaCache: 'none' and auto-update on every open/resume
  async function forceUpdateApp(el) {
    if (reloading) return;
    reloading = true;
    if (el) {
      el.textContent = 'Updating... / 正在强制更新...';
      el.style.opacity = '0.85';
    }
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      localStorage.removeItem('gggg2d_wiki_photos_v49');
      localStorage.removeItem('gggg2d_wiki_photos_v50');
    } catch (_) {}
    const url = new URL(window.location.href);
    url.searchParams.set('_u', Date.now().toString());
    window.location.replace(url.toString());
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js', { scope: './', updateViaCache: 'none' })
        .then((reg) => {
          swReg = reg;
          // Check immediately on app open
          reg.update().catch(() => {});
          if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          reg.addEventListener('updatefound', () => {
            const nw = reg.installing;
            if (!nw) return;
            nw.addEventListener('statechange', () => {
              if (nw.state === 'installed' && navigator.serviceWorker.controller) {
                nw.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          });
        })
        .catch(() => {});
    });

    // Also check for updates whenever user switches back into the app
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && swReg) {
        swReg.update().catch(() => {});
      }
    });
  }

  // 2. Click version badge (#game-version) to force-clear cache & pull latest build immediately
  function bindVersionForceUpdate() {
    const verEl = document.getElementById('game-version');
    if (!verEl || verEl.__boundForceUpdate) return;
    verEl.__boundForceUpdate = true;
    verEl.style.cursor = 'pointer';
    verEl.style.padding = '4px 12px';
    verEl.style.borderRadius = '999px';
    verEl.style.border = '1px solid rgba(251, 191, 36, 0.35)';
    verEl.style.background = 'rgba(26, 17, 10, 0.65)';
    verEl.title = 'Click to force update / 点击版本号强制更新';
    verEl.addEventListener('click', () => forceUpdateApp(verEl));
  }

  // 3. Disable context menu for native touch/mouse game feel
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // 4. Keep screen awake during gameplay
  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      await navigator.wakeLock.request('screen');
    } catch (_) {}
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestWakeLock();
  });
  window.addEventListener('pointerdown', requestWakeLock, { once: true });

  // 5. Support both portrait and landscape seamlessly
  try {
    if (screen.orientation && typeof screen.orientation.unlock === 'function') {
      screen.orientation.unlock();
    }
  } catch (_) {}

  let resizeTimer = null;
  function syncViewport() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 80);
  }
  window.addEventListener('orientationchange', syncViewport);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewport);
  }

  // 6. Install prompt UI (Web Install API -> beforeinstallprompt -> iOS Safari guide)
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true;

  function initInstallBanner() {
    bindVersionForceUpdate();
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
