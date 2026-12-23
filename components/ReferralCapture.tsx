'use client';

import { useEffect } from 'react';
import { referralCodeFromUrl, savePendingReferral } from '@/lib/referrals';

/**
 * Guarda el código de quien recomendó (posib.dev/?ref=K7XQ2M) en este
 * navegador, entre páginas y mientras la persona crea su cuenta. Al entrar al
 * panel, ReferralClaimer lo registra en el Worker. Vive en el layout raíz para
 * que el enlace funcione hacia cualquier página.
 */
export default function ReferralCapture() {
  useEffect(() => {
    const code = referralCodeFromUrl(window.location.search);
    if (code) savePendingReferral(code);
  }, []);
  return null;
}
