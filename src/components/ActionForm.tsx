'use client';

import { useActionState, type ReactNode } from 'react';
import type { FormAction, FormState } from '@/lib/action-state';

interface Props {
  action: FormAction;
  children?: ReactNode;
  submit: string;
  className?: string;
  /** Botão e mensagem na mesma linha que os campos (formulários pequenos). */
  inline?: boolean;
  variant?: 'primary' | 'ghost' | 'danger';
  small?: boolean;
}

/** Formulário ligado a uma ação de servidor, com estado de envio e mensagens de erro/sucesso. */
export default function ActionForm({ action, children, submit, className = '', inline, variant = 'primary', small }: Props) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const btn = ['btn', variant === 'ghost' ? 'btn-ghost' : variant === 'danger' ? 'btn-danger' : '', small ? 'btn-sm' : ''].join(' ');
  return (
    <form action={formAction} className={`${inline ? 'flex flex-wrap items-end gap-3' : 'stack'} ${className}`}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={btn} disabled={pending} aria-busy={pending}>
          {submit}
        </button>
        {state.error && <p role="alert" className="feedback-bad text-sm">{state.error}</p>}
        {state.ok && <p role="status" className="feedback-ok text-sm">{state.ok}</p>}
      </div>
    </form>
  );
}
