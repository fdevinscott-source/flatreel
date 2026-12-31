import {
  STUDIO_ENODARE_VIDEO_B64,
  STUDIO_ENODARE_POSTER_B64,
} from '../../../../lib/studio-media-data';

// Serves the Ad Studio page's Enodare proof media from the base64
// payloads in lib/studio-media-data.js (the snapshot-push deploy path
// carries text only — same pattern as app/api/gallery/[file], kept as
// its own route so each media module compiles separately). Strict
// allowlist; anything else 404s. MP4s support Range requests so
// browsers can start playback before the whole file lands.
const MEDIA = {
  'enodare-puzzle-tee.mp4': { b64: STUDIO_ENODARE_VIDEO_B64, type: 'video/mp4' },
  'enodare-puzzle-tee.jpg': { b64: STUDIO_ENODARE_POSTER_B64, type: 'image/jpeg' },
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
