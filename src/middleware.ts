import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { DEFAULT_LANG, isLang } from '@/lib/i18n';

const LANG_COOKIE = 'ffclao-lang';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split('/')[1];

  // 1) Sem prefixo de idioma: redireciona para /pt ou /en (cookie, depois idioma do navegador).
  if (!isLang(first)) {
    const saved = request.cookies.get(LANG_COOKIE)?.value;
    const accept = (request.headers.get('accept-language') ?? '').split(',')[0] ?? '';
    const lang = isLang(saved) ? saved : /^en/i.test(accept) ? 'en' : DEFAULT_LANG;
    const url = request.nextUrl.clone();
    url.pathname = `/${lang}${pathname === '/' ? '' : pathname}`;
    return NextResponse.redirect(url);
  }

  // 2) Renova a sessão (cookies) e lembra o idioma.
  const cookieOpts = { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' as const };
  let response = NextResponse.next({ request });
  response.cookies.set(LANG_COOKIE, first, cookieOpts);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && key) {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          response.cookies.set(LANG_COOKIE, first, cookieOpts);
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    // Renova a sessão sem pedir nada à rede quando o token ainda é válido (verificação local).
    await supabase.auth.getClaims();
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|auth/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
