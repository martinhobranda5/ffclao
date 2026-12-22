import type { ReactNode } from 'react';

/** Reinicia a animação de entrada em cada mudança de página. */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-in">{children}</div>;
}
