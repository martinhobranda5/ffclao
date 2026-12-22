# FFCLAO · Plataforma

Site e base de dados da Free Fire Competitive League AO.
Next.js 15 + TypeScript + Tailwind, Supabase (Postgres e autenticação), PT/EN em `/pt` e `/en`.

Formatos de campeonato: 1x1, 2x2, 3x3, 4x4 e Mapa aberto.

## Projeto Supabase já criado

O projeto **ffclao** já existe (região Paris) e tem as migrações 0001 a 0007 aplicadas (a 0008 é nova: corre-a no SQL Editor), incluindo o bucket público de imagens `media`.
Basta copiar `.env.example` para `.env.local`, correr `npm install` e `npm run dev`. Na Netlify, define as mesmas variáveis.

Falta só configurar no painel do Supabase (Authentication > URL Configuration): **Site URL** = endereço do site e, em **Redirect URLs**, `https://O_TEU_SITE/auth/callback` (e `http://localhost:3000/auth/callback` para testes).

## Imagens

Logótipos de equipas, banners e patrocinadores podem ser carregados do computador (PNG, JPG, WebP ou GIF, até 3 MB) ou indicados por endereço https. Ficam no bucket público `media`:
organização escreve em `banners/` e `sponsors/`, o capitão só em `teams/<id da equipa>/`, e cada jogador só em `avatars/<o seu id>/`.

## Funcionalidades do site

- **Equipa:** logótipo, plantel, estatísticas, troféus e histórico de campeonatos.
- **Campeonato:** informação, equipas inscritas, calendário, classificação (formato pontos) ou quadro de eliminação interativo com o design FFCLAO, em duas metades que convergem para a final; cresce sozinho com as vagas (4, 8, 16, 32...). A página atualiza sozinha a cada 30 s enquanto o campeonato decorre. No quadro, clica numa equipa para realçar o percurso.
- **Início:** banners, comunicados, campeonatos em destaque e patrocinadores. Página `/news` com tudo o que foi publicado.
- **Administração** (`/admin`): inscrições, pagamentos, campeonatos (partidas, resultados, quadro), equipas, conteúdo (banners, comunicados e notícias, patrocinadores) e utilizadores.

## O que já funciona

- Registo, login, logout e recuperação de palavra-passe (nickname, ID de jogo, email e país).
- Perfil editável. O ID de jogo fica bloqueado enquanto o jogador está num campeonato por terminar.
- Equipas: criar, convidar por nickname, aceitar ou recusar, remover, passar a capitania, sair, dissolver.
- Inscrições: o capitão escolhe os jogadores (o tamanho depende da modalidade). No 1x1 o jogador inscreve-se sozinho.
- Lista de espera automática quando as vagas acabam.
- Pagamento manual: o jogador envia referência ou comprovativo e a organização confirma.
- Painel da organização: validar inscrições e pagamentos, criar campeonatos, criar partidas, guardar resultados, publicar.
- Rankings por modalidade, temporada e região (Angola, África, Global), para equipas e jogadores, recalculados ao publicar cada partida.
- Segurança na base de dados: regras por linha (RLS), funções que validam permissões, auditoria de alterações.

## Pôr a funcionar

### 1. Base de dados (Supabase)

1. Cria um projeto em https://supabase.com (região mais próxima, por exemplo `eu-west`).
2. Em **SQL Editor**, corre por ordem o conteúdo de:
   - `supabase/migrations/0001_schema.sql`
   - `supabase/migrations/0002_functions.sql`
   - `supabase/migrations/0003_security.sql`
   - `supabase/migrations/0004_save_results.sql`
   - `supabase/migrations/0005_content_bracket.sql`
   - `supabase/migrations/0006_storage.sql`
   - `supabase/migrations/0007_set_updated_at_search_path.sql`
   - `supabase/migrations/0008_url_checks.sql`
3. Em **Authentication → URL Configuration**:
   - Site URL: o endereço do site (em desenvolvimento `http://localhost:3000`).
   - Redirect URLs: acrescenta `http://localhost:3000/auth/callback` e o mesmo com o teu domínio.
4. Em **Authentication → Providers → Email**: mantém a confirmação de email ligada.

### 2. Tornar-te administrador

Cria primeiro a tua conta no site. Depois, no SQL Editor:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = 'O_TEU_EMAIL';
```

Para dar acesso à organização (valida inscrições e regista resultados), usa `'organizer'` em vez de `'admin'`.
Só administradores despublicam resultados, dispensam pagamentos, apagam equipas, mudam papéis de utilizadores e apagam quadros.

### 3. Correr o site

```bash
cp .env.example .env.local     # preenche as 3 variáveis
npm install
npm run dev
```

As chaves estão em **Project Settings → API**. Usa a chave pública (`sb_publishable_...` ou `anon`).
Nunca uses a `service_role` no site.

### 4. Publicar na Netlify

Na Netlify: *Add new site → Import an existing project* e escolhe o repositório (o `netlify.toml` já traz o comando de build). Define as variáveis de ambiente `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL` (endereço final, sem barra no fim) e `NEXT_PUBLIC_CONTACT_EMAIL`. A Netlify deteta o Next.js e instala sozinha o adaptador necessário.

Depois, em *Domain management*, liga o teu domínio.

### 5. Testes da base de dados

```bash
npm run test:db
```

Corre as migrações num Postgres local e verifica 58 cenários: registo, equipas, inscrições, pagamentos, aprovação, resultados, rankings, regiões e permissões.

## Como funciona

- **Inscrição:** pendente → a organização aprova → aprovada. Se houver taxa, o pagamento tem de estar confirmado antes de aprovar.
- **Conflito de interesses:** quem faz parte de uma inscrição não a pode avaliar, nem um administrador.
- **Resultados:** a organização regista posição e abates de cada jogador (os abates da equipa são a soma). Ao publicar, os pontos são calculados no servidor e os rankings atualizados. Depois de publicado, só um administrador pode despublicar para corrigir.
- **Pontuação por omissão:** 12, 9, 8, 7, 6, 5, 4, 3, 2, 1 pela posição e 1 ponto por abate. Edita-se na tabela `scoring_rules`, ou por campeonato em `tournaments.scoring_override`.
- **Regiões:** um campeonato de Angola conta em Angola, África e Global. Um campeonato africano conta em África e Global.
- **Temporadas:** a migração cria a "Season 01". Novas temporadas inserem-se na tabela `seasons`.

## Ainda não incluído

- Painéis de jogador, capitão e administrador (próxima etapa).
- Página pública de perfil de jogador, notícias, calendário geral, Premium, publicidade e Hall of Fame.
- Envio de imagens (Cloudinary): por agora o logótipo da equipa é um endereço `https`.
- Pagamento online: o pagamento é confirmado à mão pela organização.
- Tipos TypeScript gerados pelo Supabase (`npx supabase gen types typescript --project-id SEU_ID`).

## Estrutura

```
supabase/migrations/   5 ficheiros SQL (tabelas, funções, segurança, resultados, quadro e conteúdo)
supabase/tests/        testes da base de dados (Postgres local)
src/app/[lang]/        páginas públicas, conta, administração
src/lib/               acesso ao Supabase, idioma, consultas
```

Ao criar novas tabelas, liga sempre o RLS (`alter table ... enable row level security`) e dá só os privilégios necessários.
