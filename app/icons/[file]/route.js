import {
  ICON_192_B64,
  ICON_512_B64,
  ICON_MASKABLE_512_B64,
  APPLE_TOUCH_ICON_B64,
} from '../../../lib/icon-data';

// Serves the PWA / home-screen icon PNGs from the base64 payloads in
// lib/icon-data.js (the snapshot-push deploy path carries text only — same
// pattern as app/api/demo-clip). Strict allowlist; anything else 404s.
const ICONS = {
  'icon-192.png': ICON_192_B64,
  'icon-512.png': ICON_512_B64,
  'icon-maskable-512.png': ICON_MASKABLE_512_B64,
  'apple-touch-icon.png': APPLE_TOUCH_ICON_B64,
};

export async function GET(_request, { params }) {
  const { file } = await params;
  const b64 = ICONS[file];
  if (!b64) {
    return new Response('Not found', { status: 404 });
  }
  const bytes = Buffer.from(b64, 'base64');
  return new Response(bytes, {
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(bytes.length),
      'Cache-Control': 'public, max-age=604800, immutable',
    },
  });
}
