import {
  GALLERY_CLASSY_VIDEO_B64,
  GALLERY_CLASSY_POSTER_B64,
  GALLERY_DENTAL_VIDEO_B64,
  GALLERY_DENTAL_POSTER_B64,
  GALLERY_ROOFING_VIDEO_B64,
  GALLERY_ROOFING_POSTER_B64,
} from '../../../../lib/gallery-media-data';

// Serves the landing-page proof-gallery media from the base64 payloads in
// lib/gallery-media-data.js (the snapshot-push deploy path carries text
// only — same pattern as app/api/hero/[file]). Strict allowlist; anything
// else 404s. MP4s support Range requests so browsers can start playback
// before the whole file lands.
const MEDIA = {
  'classy-studio.mp4': { b64: GALLERY_CLASSY_VIDEO_B64, type: 'video/mp4' },
  'classy-studio.jpg': { b64: GALLERY_CLASSY_POSTER_B64, type: 'image/jpeg' },
  'dental.mp4': { b64: GALLERY_DENTAL_VIDEO_B64, type: 'video/mp4' },
  'dental.jpg': { b64: GALLERY_DENTAL_POSTER_B64, type: 'image/jpeg' },
  'roofing.mp4': { b64: GALLERY_ROOFING_VIDEO_B64, type: 'video/mp4' },
  'roofing.jpg': { b64: GALLERY_ROOFING_POSTER_B64, type: 'image/jpeg' },
};

export async function GET(request, { params }) {
  const { file } = await params;
  const media = MEDIA[file];
  if (!media) {
    return new Response('Not found', { status: 404 });
  }
  const bytes = Buffer.from(media.b64, 'base64');
  const total = bytes.length;
  const headers = {
    'Content-Type': media.type,
    'Cache-Control': 'public, max-age=604800, immutable',
    'Accept-Ranges': 'bytes',
  };

  const range = request.headers.get('range');
  if (range && media.type === 'video/mp4') {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (match) {
      let start = match[1] === '' ? 0 : Number(match[1]);
      let end = match[2] === '' ? total - 1 : Number(match[2]);
      if (match[1] === '' && match[2] !== '') {
        start = Math.max(0, total - Number(match[2]));
        end = total - 1;
      }
      if (start > end || start >= total) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${total}` },
        });
      }
      end = Math.min(end, total - 1);
      const chunk = bytes.subarray(start, end + 1);
      return new Response(chunk, {
        status: 206,
        headers: {
          ...headers,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Content-Length': String(chunk.length),
        },
      });
    }
  }

  return new Response(bytes, {
    headers: { ...headers, 'Content-Length': String(total) },
  });
}
