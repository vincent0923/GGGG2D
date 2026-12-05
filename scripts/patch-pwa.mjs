import fs from 'node:fs';

// 1. Patch index.html with native PWA tags, v49 version bump, and realistic animal cards module
let html = fs.readFileSync('index.html', 'utf8');

html = html.replace(
  /<meta\s+name="viewport"\s+content="([^"]*)"\s*\/?>/i,
  (m, content) =>
    content.includes('viewport-fit=cover')
      ? m
      : `<meta name="viewport" content="${content}, viewport-fit=cover">`
);

// Bump visible game version to Version 49
html = html.replace(/(id="game-version"[^>]*>)Version\s+\d+(<\/div>)/i, '$1Version 49$2');

const pwaBlock = [
  '<!-- PWA-START -->',
  '    <link rel="manifest" href="./manifest.webmanifest">',
  '    <link rel="icon" type="image/svg+xml" href="./icon.svg">',
  '    <link rel="apple-touch-icon" href="./apple-touch-icon.png">',
  '    <meta name="theme-color" content="#120c07">',
  '    <meta name="mobile-web-app-capable" content="yes">',
  '    <meta name="apple-mobile-web-app-capable" content="yes">',
  '    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
  '    <meta name="apple-mobile-web-app-title" content="Gungang 2D">',
  '    <link rel="stylesheet" href="./pwa.css">',
  '    <script defer src="./pwa.js"></script>',
  '    <script defer src="./animals-v49.js"></script>',
  '<!-- PWA-END -->'
].join('\n');

if (/<!-- PWA-START -->[\s\S]*?<!-- PWA-END -->/.test(html)) {
  html = html.replace(/<!-- PWA-START -->[\s\S]*?<!-- PWA-END -->/, pwaBlock);
} else {
  html = html.replace(/<\/head>/i, `${pwaBlock}\n</head>`);
}

fs.writeFileSync('index.html', html, 'utf8');

// 2. Update manifest.webmanifest with PNG + SVG icons and root start_url
const manifest = {
  id: './',
  name: 'Gungang Gingang 2D: The Nuga Quest',
  short_name: 'Gungang 2D',
  description: '2D isometric RTS & Australian adventure game.',
  start_url: './',
  scope: './',
  display: 'fullscreen',
  display_override: ['fullscreen', 'standalone', 'minimal-ui'],
  orientation: 'landscape',
  background_color: '#120c07',
  theme_color: '#120c07',
  categories: ['games'],
  icons: [
    { src: './icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: './icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: './icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    { src: './icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }
  ]
};
fs.writeFileSync('manifest.webmanifest', JSON.stringify(manifest, null, 2) + '\n', 'utf8');

// 3. Update sw.js to v49 cache, include animals-v49.js, and cache verified CORS wildlife photos for offline viewing
const sw = `const CACHE_NAME = 'gggg2d-v49-1';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './pwa.css',
  './pwa.js',
  './animals-v49.js',
  './icon.svg',
  './icon-maskable.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(
        CORE_ASSETS.map((url) => cache.add(url).catch(() => {}))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Cache verified CORS wildlife photos & Wikipedia summaries so viewed animal cards work offline
  const isWikiMedia =
    url.hostname === 'upload.wikimedia.org' ||
    (url.hostname === 'en.wikipedia.org' && url.pathname.startsWith('/api/rest_v1/page/summary/'));

  if (isWikiMedia) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === 'cors') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  const isFreshAsset =
    request.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.webmanifest') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css');

  if (isFreshAsset) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
`;
fs.writeFileSync('sw.js', sw, 'utf8');
console.log('PWA & v49 wildlife field guide patch complete.');
