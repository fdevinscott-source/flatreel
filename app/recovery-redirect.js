'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Password-recovery links are addressed to /reset-password, but if that URL
// is not in the Supabase project's redirect allowlist, GoTrue falls back to
// the project Site URL (this site's root) with the recovery payload still
// attached to the URL. Forward any arrived recovery payload to
// /reset-password, payload intact, so the flow works either way. Mounted on
// the landing page and the login page — the two places a fallback link can
// land.
export default function RecoveryRedirect() {
  const router = useRouter();
  useEffect(() => {
    const { search, hash } = window.location;
    const searchParams = new URLSearchParams(search);
    const hashParams = new URLSearchParams(hash.replace(/^#/, ''));
    const isRecovery =
      hashParams.get('type') === 'recovery' ||
      searchParams.has('code') ||
      searchParams.has('token');
    if (isRecovery) {
      router.replace(`/reset-password${search}${hash}`);
    }
  }, [router]);
  return null;
}
