import { DEMO_CLIP_B64 } from '../../../lib/demo-clip-data';

export async function GET() {
  const bytes = Buffer.from(DEMO_CLIP_B64, 'base64');
  return new Response(bytes, {
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Length': String(bytes.length),
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
