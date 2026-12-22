'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Atualiza a página de 30 em 30 segundos enquanto está visível (para resultados em direto). */
export default function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') router.refresh(); };
    const id = setInterval(tick, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}
