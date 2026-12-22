import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

/** Cliente Supabase para componentes de servidor e ações. Usa a sessão do utilizador (cookies), por isso as regras RLS aplicam-se. */
export async function createClient() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Chamado a partir de um componente de servidor: o middleware já renova a sessão.
        }
      },
    },
  });
}
