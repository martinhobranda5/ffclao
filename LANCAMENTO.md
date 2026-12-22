# FFCLAO · Checklist de lançamento

Estado: o código passa em `typecheck`, `build` e nos 65 testes de base de dados. O que está abaixo depende de contas e de pessoas.

## A. Base de dados (Supabase)
- [ ] Correr no SQL Editor a migração `supabase/migrations/0008_url_checks.sql` (as 0001–0007 já estão aplicadas).
- [ ] Authentication → URL Configuration: Site URL = domínio final; Redirect URLs = `https://DOMINIO/auth/callback` e `http://localhost:3000/auth/callback`.
- [ ] Authentication → Providers → Email: confirmação de email ligada.
- [ ] Authentication → Rate limits / CAPTCHA: ligar proteção contra registos em massa (recomendado).
- [ ] Authentication → Email templates: rever textos e remetente (em produção, configurar SMTP próprio; o email padrão do Supabase tem limite baixo).
- [ ] Criar a tua conta no site e torná-la administradora:
  `insert into public.user_roles (user_id, role) select id, 'admin' from auth.users where email = 'O_TEU_EMAIL';`
- [ ] Confirmar que o bucket `media` existe, é público e limita a 3 MB (já criado pela 0006).

## B. Netlify
- [ ] Criar o site na Netlify a partir do projeto (o `netlify.toml` já está incluído). Variáveis (Site configuration → Environment variables): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL` (domínio final, com https), `NEXT_PUBLIC_CONTACT_EMAIL` (aparece na política de privacidade).
- [ ] Nunca pôr a chave `service_role` no site.
- [ ] Domain management: ligar o domínio e confirmar HTTPS.
- [ ] Depois do primeiro deploy, confirmar que `/pt/admin` sem sessão redireciona e que o login funciona (testa o middleware na Netlify).

## C. Conteúdo
- [ ] Rever `/pt/privacy` e `/pt/rules` (rascunhos em `src/lib/legal.ts`); ideal: um jurista rever antes do lançamento.
- [ ] Criar banners, patrocinadores e o primeiro comunicado em Admin → Conteúdo.
- [ ] Criar a **FFCLAO Squad Cup #001** (12 vagas, formato eliminação) em Admin → Campeonatos e escrever o regulamento da página.

## D. Testes manuais com o site ligado (30–45 min)
1. Registar duas contas, confirmar o email, entrar e sair; testar "esqueci a palavra-passe".
2. Capitão cria equipa, convida jogadores por nickname; os convidados aceitam.
3. Carregar logótipo da equipa (PNG/JPG/WebP/GIF até 3 MB; um SVG ou ficheiro maior tem de ser recusado).
4. Inscrever a equipa no campeonato; aprovar na administração; testar a lista de espera com a 13.ª equipa.
5. Gerar o chaveamento, registar resultados, ver o vencedor avançar e o campeão no fim.
6. Com uma conta de jogador normal, confirmar que `/pt/admin` redireciona para a página inicial.
7. Ver o site no telemóvel (PT e EN).

## E. Beta
- [ ] Convidar 2–3 equipas reais; ficar com uma lista dos problemas que encontrarem.
- [ ] Só depois divulgar publicamente.
