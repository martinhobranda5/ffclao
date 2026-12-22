import { createClient as createSupabase } from '@supabase/supabase-js';

/**
 * Cliente só para páginas públicas (sem sessão). As respostas ficam em cache 30 s no servidor,
 * por isso trocar de página não obriga a nova viagem à base de dados. Alterações feitas pela
 * administração limpam a cache (tag "public") logo a seguir.
 */
export function createPublicClient() {
  return createSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, next: { revalidate: 30, tags: ['public'] } }),
    },
  });
}
