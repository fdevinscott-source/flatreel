import { PRODUCT_NAME } from '../lib/config.js';

// Web app manifest (served by Next at /manifest.webmanifest and auto-linked).
// Makes FlatReel installable: "Install app / Add to Home Screen" on phones,
// opening full-screen (standalone) like a native app. Icons are PNG payloads
// served by app/icons/[file]/route.js — see lib/icon-data.js for why they are
// embedded rather than static files. Colors match app/globals.css.
export default function manifest() {
  return {
    name: PRODUCT_NAME,
    short_name: PRODUCT_NAME,
    description:
      'Generate AI video for one flat monthly price. No credits, no expiry, no per-render meters. Failed generations never cost you anything.',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0b0e14',
    theme_color: '#0b0e14',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
