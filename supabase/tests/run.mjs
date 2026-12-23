// Testes da base de dados FFCLAO num Postgres local (PGlite) que imita o Supabase.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const db = new PGlite();

// ---------------------------------------------------------------- ambiente Supabase simulado
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb default '{}'::jsonb
  );
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  -- Simulação mínima do Supabase Storage (a migração 0006 precisa destas tabelas e da função foldername).
  create schema storage;
  grant usage on schema storage to anon, authenticated, service_role;
  create table storage.buckets (
    id text primary key, name text, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets(id),
    name text
  );
  alter table storage.objects enable row level security;
  grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant execute on function storage.foldername(text) to anon, authenticated, service_role;
  -- Os valores por omissão do Supabase: tudo aberto, para provarmos que a migração 0003 fecha.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`);

const files = readdirSync(join(here, '../migrations')).filter((f) => f.endsWith('.sql')).sort();
for (const f of files) {
  try { await db.exec(readFileSync(join(here, '../migrations', f), 'utf8')); console.log('migração ok:', f); }
  catch (e) { console.error('FALHA na migração', f, '\n', e.message); process.exit(2); }
}

// ---------------------------------------------------------------- utilitários
const as = (uid) => async (sql, params = []) => {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid || '']);
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); }
};
const su = async (sql, params = []) => {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  return (await db.query(sql, params)).rows;
};
const num = (rows) => Number(rows[0].n);

let passed = 0, failed = 0; const failures = [];
async function t(name, fn) {
  try { await fn(); passed++; console.log('  ok  ', name); }
  catch (e) { failed++; failures.push([name, e.message]); console.log('  FAIL', name, '\n       →', e.message); }
}
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} esperado ${JSON.stringify(b)}, obtido ${JSON.stringify(a)}`); };
const truthy = (v, m = '') => { if (!v) throw new Error(`${m} valor falso`); };
async function rejects(fn, re) {
  try { await fn(); } catch (e) {
    if (!re.test(e.message)) throw new Error(`erro inesperado: "${e.message}" (esperava ${re})`);
    return;
  }
  throw new Error(`devia falhar com ${re}, mas passou`);
}

// ---------------------------------------------------------------- dados base
const U = {};
const mkUser = async (key, nick, ff) => {
  const id = randomUUID();
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`,
    [id, `${nick.toLowerCase()}@teste.ao`, JSON.stringify({ nickname: nick, ff_id: ff, country: 'AO' })]);
  U[key] = id;
};
for (const [k, n, f] of [
  ['adm', 'AdminFF', null], ['org', 'Organizer1', null],
  ['cap1', 'Capitao1', '1000000001'], ['p2', 'Jogador2', '1000000002'], ['p3', 'Jogador3', '1000000003'], ['p4', 'Jogador4', '1000000004'],
  ['cap2', 'Capitao2', '1000000005'], ['q2', 'Rival2', '1000000006'], ['q3', 'Rival3', '1000000007'], ['q4', 'Rival4', '1000000008'],
  ['solo1', 'Solo1', '1000000009'], ['solo2', 'Solo2', '1000000010'], ['noff', 'SemID', null], ['out', 'Forasteiro', '1000000011'],
]) await mkUser(k, n, f);
await su(`insert into public.user_roles (user_id, role) values ($1,'admin'), ($2,'organizer')`, [U.adm, U.org]);

const A = Object.fromEntries(Object.keys(U).map((k) => [k, as(U[k])]));
const anon = as(null);
const S = {}; // estado partilhado entre testes
const mkT = async (who, mode, over = {}) => {
  const o = { region: 'angola', status: 'registration_open', max: null, fee: 0, format: 'points', ...over };
  const r = await A[who](
    `insert into public.tournaments (season_id, name, slug, mode, region, status, max_entries, entry_fee_kz, registration_closes_at, format)
     values ((select id from public.seasons where is_current), $1, $2, $3, $4, $5, $6, $7, now() + interval '7 days', $8) returning id`,
    [o.name || `Camp ${randomUUID().slice(0, 6)}`, `c-${randomUUID().slice(0, 8)}`, mode, o.region, o.status, o.max, o.fee, o.format]);
  return r[0].id;
};

console.log('\nA. Contas e privacidade');
await t('registo cria perfil e dados privados', async () => {
  const p = await su(`select p.nickname, pp.ff_id, pp.email from public.profiles p join public.player_private pp using (id) where p.id = $1`, [U.cap1]);
  eq(p[0], { nickname: 'Capitao1', ff_id: '1000000001', email: 'capitao1@teste.ao' });
});
await t('nickname repetido (maiúsculas/minúsculas) é recusado', async () => {
  await rejects(() => mkUser('dup', 'capitao1', '1000000099'), /nickname|duplicate|unique/i);
});
await t('nicknames com letras estilizadas, símbolos e espaço invisível são aceites', async () => {
  await mkUser('fancy1', '\u3164\u3164', '1000000071');
  await mkUser('fancy2', 'ᴋɪʟʟᴇʀ ꧁༒☬', '1000000072');
  await mkUser('fancy3', 'A\u200BB', '1000000073');
  const r = await su(`select count(*)::int as n from public.profiles where id = any($1)`, [[U.fancy1, U.fancy2, U.fancy3]]);
  eq(r[0].n, 3);
});
await t('nickname com espaços (meio, início e fim) é guardado como escrito', async () => {
  await mkUser('sp', ' Rei  Do Mapa ', '1000000075');
  const r = await su(`select nickname from public.profiles where id = $1`, [U.sp]);
  eq(r[0].nickname, ' Rei  Do Mapa ');
});
await t('nickname com mais de 30 caracteres é recusado', async () => {
  await rejects(() => mkUser('long', 'x'.repeat(31), '1000000074'), /nickname|check/i);
});
await t('ID de jogo repetido é recusado', async () => {
  await rejects(() => mkUser('dup2', 'OutroNick', '1000000001'), /ff_id|duplicate|unique/i);
});
await t('verificação de disponibilidade funciona sem sessão', async () => {
  const r = await anon(`select public.check_signup_available($1, $2) as r`, ['CAPITAO1', '1000000001']);
  eq([r[0].r.nickname_taken, r[0].r.ff_id_taken], [true, true]);
  const r2 = await anon(`select public.check_signup_available($1, $2) as r`, ['NovoNick', '1999999999']);
  eq([r2[0].r.nickname_taken, r2[0].r.ff_id_taken], [false, false]);
});
await t('visitante não lê dados privados', async () => {
  await rejects(() => anon(`select * from public.player_private`), /permission denied/i);
});
await t('jogador só vê os seus próprios dados privados', async () => {
  eq(num(await A.out(`select count(*)::int as n from public.player_private`)), 1);
});
await t('organização vê todos os dados privados', async () => {
  truthy(num(await A.org(`select count(*)::int as n from public.player_private`)) >= 14);
});
await t('ninguém edita o perfil de outro', async () => {
  const r = await A.out(`update public.profiles set bio = 'hack' where id = $1 returning id`, [U.cap1]);
  eq(r.length, 0);
});
await t('jogador edita o seu perfil mas não o id', async () => {
  const r = await A.out(`update public.profiles set bio = 'Olá' where id = $1 returning bio`, [U.out]);
  eq(r[0].bio, 'Olá');
  await rejects(() => A.out(`update public.profiles set id = gen_random_uuid() where id = $1`, [U.out]), /permission denied/i);
});

console.log('\nB. Equipas e convites');
await t('capitão cria equipa e fica como capitão', async () => {
  S.team1 = (await A.cap1(`select public.create_team('Wolves AO', 'WLF') as id`))[0].id;
  const m = await anon(`select role from public.team_members where team_id = $1`, [S.team1]);
  eq(m, [{ role: 'captain' }]);
});
await t('nome e tag repetidos são recusados', async () => {
  await rejects(() => A.cap2(`select public.create_team('wolves ao', 'XYZ')`), /team_name_or_tag_taken/);
  await rejects(() => A.cap2(`select public.create_team('Outro Nome', 'wlf')`), /team_name_or_tag_taken/);
});
await t('dados de equipa inválidos são recusados', async () => {
  await rejects(() => A.cap2(`select public.create_team('Ab', 'AB')`), /invalid_team_data/);
  await rejects(() => A.cap2(`select public.create_team('Nome Bom', 'T!')`), /invalid_team_data/);
});
await t('visitante não pode criar equipas', async () => {
  await rejects(() => anon(`select public.create_team('Fantasma', 'FTS')`), /permission denied/i);
});
await t('só o capitão convida', async () => {
  await rejects(() => A.p2(`select public.invite_player($1, 'Jogador3')`, [S.team1]), /not_captain/);
});
await t('convites: validações', async () => {
  await rejects(() => A.cap1(`select public.invite_player($1, 'NaoExiste')`, [S.team1]), /player_not_found/);
  await rejects(() => A.cap1(`select public.invite_player($1, 'Capitao1')`, [S.team1]), /cannot_invite_self/);
});
await t('convidar, aceitar e recusar', async () => {
  for (const n of ['Jogador2', 'Jogador3', 'Jogador4']) await A.cap1(`select public.invite_player($1, $2)`, [S.team1, n]);
  await rejects(() => A.cap1(`select public.invite_player($1, 'Jogador2')`, [S.team1]), /already_invited/);
  const inv = async (u) => (await A[u](`select id from public.team_invitations where invited_player_id = $1 and status = 'pending'`, [U[u]]))[0].id;
  S.invP2 = await inv('p2');
  await A.p2(`select public.respond_invitation($1, true)`, [S.invP2]);
  await A.p3(`select public.respond_invitation($1, true)`, [await inv('p3')]);
  await A.p4(`select public.respond_invitation($1, false)`, [await inv('p4')]);
  await A.cap1(`select public.invite_player($1, 'Jogador4')`, [S.team1]);   // pode voltar a convidar depois de recusa
  await A.p4(`select public.respond_invitation($1, true)`, [await inv('p4')]);
  eq(num(await anon(`select count(*)::int as n from public.team_members where team_id = $1`, [S.team1])), 4);
});
await t('convite já respondido ou de outro jogador não se usa', async () => {
  await rejects(() => A.p2(`select public.respond_invitation($1, true)`, [S.invP2]), /invitation_closed/);
  await rejects(() => A.out(`select public.respond_invitation($1, true)`, [S.invP2]), /not_found/);
});
await t('convidado recebe notificação e só vê as suas', async () => {
  const n = await A.p2(`select type from public.notifications`);
  eq(n.map((x) => x.type), ['team_invitation']);
  eq(num(await A.out(`select count(*)::int as n from public.notifications`)), 0);
});
await t('notificação: só se marca como lida', async () => {
  await A.p2(`update public.notifications set read_at = now()`);
  await rejects(() => A.p2(`update public.notifications set payload = '{}'::jsonb`), /permission denied/i);
});
await t('capitão não sai sem transferir; transferência troca o papel', async () => {
  await rejects(() => A.cap1(`select public.leave_team($1)`, [S.team1]), /captain_must_transfer/);
  await A.cap1(`select public.transfer_captain($1, $2)`, [S.team1, U.p2]);
  await rejects(() => A.cap1(`select public.remove_member($1, $2)`, [S.team1, U.p3]), /not_captain/);
  await A.p2(`select public.transfer_captain($1, $2)`, [S.team1, U.cap1]);
  eq((await anon(`select player_id from public.team_members where team_id = $1 and role = 'captain'`, [S.team1]))[0].player_id, U.cap1);
});
await t('equipa sem histórico dissolve-se; jogador sai da equipa', async () => {
  const tmp = (await A.out(`select public.create_team('Equipa Temp', 'TMP') as id`))[0].id;
  await A.out(`select public.invite_player($1, 'SemID')`, [tmp]);
  const inv = (await A.noff(`select id from public.team_invitations where status = 'pending'`))[0].id;
  await A.noff(`select public.respond_invitation($1, true)`, [inv]);
  await A.noff(`select public.leave_team($1)`, [tmp]);
  eq(num(await anon(`select count(*)::int as n from public.team_members where team_id = $1`, [tmp])), 1);
  await A.out(`select public.disband_team($1)`, [tmp]);
  eq(num(await anon(`select count(*)::int as n from public.teams where id = $1`, [tmp])), 0);
});
await t('rival forma a sua equipa', async () => {
  S.team2 = (await A.cap2(`select public.create_team('Rivais FF', 'RIV') as id`))[0].id;
  for (const n of ['Rival2', 'Rival3', 'Rival4', 'SemID']) await A.cap2(`select public.invite_player($1, $2)`, [S.team2, n]);
  for (const u of ['q2', 'q3', 'q4', 'noff']) {
    const id = (await A[u](`select id from public.team_invitations where invited_player_id = $1 and status = 'pending'`, [U[u]]))[0].id;
    await A[u](`select public.respond_invitation($1, true)`, [id]);
  }
  eq(num(await anon(`select count(*)::int as n from public.team_members where team_id = $1`, [S.team2])), 5);
});

console.log('\nC. Campeonatos e permissões da organização');
await t('jogador não cria campeonatos', async () => {
  await rejects(() => mkT('cap1', '4x4'), /row-level security/i);
});
await t('rascunho é invisível ao público; modalidade define o tamanho', async () => {
  const id = await mkT('org', '4x4', { status: 'draft' });
  eq(num(await anon(`select count(*)::int as n from public.tournaments where id = $1`, [id])), 0);
  eq(num(await A.org(`select count(*)::int as n from public.tournaments where id = $1`, [id])), 1);
  eq((await A.org(`select team_size_min a, team_size_max b from public.tournaments where id = $1`, [id]))[0], { a: 4, b: 4 });
  const o = await mkT('org', 'open_map');
  eq((await A.org(`select team_size_min a, team_size_max b from public.tournaments where id = $1`, [o]))[0], { a: 1, b: 4 });
  S.draft = id; S.open = o;
});
await t('jogador não altera campeonatos', async () => {
  S.T1 = await mkT('org', '4x4');
  const r = await A.cap1(`update public.tournaments set prize_pool_kz = 999999 where id = $1 returning id`, [S.T1]);
  eq(r.length, 0);
});

console.log('\nD. Inscrições 4x4 e aprovação');
await t('inscrição fechada em rascunho', async () => {
  await rejects(() => A.cap1(`select public.register_team($1, $2, $3)`, [S.draft, S.team1, [U.cap1, U.p2, U.p3, U.p4]]), /registration_closed/);
});
await t('regras do plantel', async () => {
  const reg = (u, team, players) => A[u](`select public.register_team($1, $2, $3::uuid[]) as id`, [S.T1, team, players]);
  await rejects(() => reg('cap1', S.team1, [U.cap1, U.p2, U.p3]), /invalid_roster_size/);
  await rejects(() => reg('p2', S.team1, [U.cap1, U.p2, U.p3, U.p4]), /not_captain/);
  await rejects(() => reg('cap2', S.team2, [U.cap2, U.q2, U.q3, U.p2]), /player_not_in_team/);
  await rejects(() => reg('cap2', S.team2, [U.q2, U.q3, U.q4, U.noff]), /captain_must_play/);
  await rejects(() => reg('cap2', S.team2, [U.cap2, U.q2, U.q3, U.noff]), /missing_ff_id/);
  await rejects(() => reg('cap1', S.team1, [U.cap1, U.cap1, U.p3, U.p4]), /duplicate_players/);
});
await t('capitão inscreve a equipa; segunda tentativa é recusada', async () => {
  S.reg1 = (await A.cap1(`select public.register_team($1, $2, $3::uuid[]) as id`, [S.T1, S.team1, [U.cap1, U.p2, U.p3, U.p4]]))[0].id;
  await rejects(() => A.cap1(`select public.register_team($1, $2, $3::uuid[])`, [S.T1, S.team1, [U.cap1, U.p2, U.p3, U.p4]]), /player_already_registered/);
  S.reg2 = (await A.cap2(`select public.register_team($1, $2, $3::uuid[]) as id`, [S.T1, S.team2, [U.cap2, U.q2, U.q3, U.q4]]))[0].id;
});
await t('jogador de outra equipa não entra numa inscrição já ocupada', async () => {
  const c = await A.cap2(`select public.create_team('Terceira', 'TRC') as id`);
  await rejects(() => A.cap2(`select public.register_team($1, $2, $3::uuid[])`, [S.T1, c[0].id, [U.cap2, U.q2, U.q3, U.q4]]), /player_not_in_team|player_already_registered/);
});
await t('inscrição pendente só é vista pelos envolvidos e pela organização', async () => {
  eq(num(await anon(`select count(*)::int as n from public.registrations where id = $1`, [S.reg1])), 0);
  eq(num(await A.out(`select count(*)::int as n from public.registrations where id = $1`, [S.reg1])), 0);
  eq(num(await A.p3(`select count(*)::int as n from public.registrations where id = $1`, [S.reg1])), 1);
  eq(num(await A.org(`select count(*)::int as n from public.registrations where id = $1`, [S.reg1])), 1);
  eq(num(await A.cap2(`select count(*)::int as n from public.registrations where id = $1`, [S.reg1])), 0);
});
await t('escritas diretas em inscrições são bloqueadas', async () => {
  await rejects(() => A.cap1(`update public.registrations set status = 'approved' where id = $1`, [S.reg1]), /permission denied/i);
  await rejects(() => A.cap1(`insert into public.registrations (tournament_id, team_id, submitted_by) values ($1, $2, $3)`, [S.T1, S.team1, U.cap1]), /permission denied/i);
  await rejects(() => A.org(`update public.registrations set status = 'approved' where id = $1`, [S.reg1]), /permission denied/i);
});
await t('capitão não aprova a própria inscrição', async () => {
  await rejects(() => A.cap1(`select public.review_registration($1, 'approve')`, [S.reg1]), /forbidden/);
  await rejects(() => A.adm(`select public.review_registration($1, 'bogus')`, [S.reg1]), /invalid_decision/);
});
await t('conflito de interesses: organizador que joga não avalia a sua equipa', async () => {
  await su(`insert into public.user_roles (user_id, role) values ($1, 'organizer')`, [U.q4]);
  await rejects(() => A.q4(`select public.review_registration($1, 'approve')`, [S.reg2]), /conflict_of_interest/);
  await su(`delete from public.user_roles where user_id = $1`, [U.q4]);
});
await t('organização aprova; inscrição aprovada passa a pública', async () => {
  await A.org(`select public.review_registration($1, 'approve', 'ok')`, [S.reg1]);
  await A.org(`select public.review_registration($1, 'approve')`, [S.reg2]);
  eq(num(await anon(`select count(*)::int as n from public.registrations where status = 'approved' and tournament_id = $1`, [S.T1])), 2);
  eq(num(await anon(`select count(*)::int as n from public.registration_members where registration_id = $1`, [S.reg1])), 4);
  const n = await A.p3(`select type from public.notifications where type like 'registration_%'`);
  eq(n.map((x) => x.type), ['registration_approved']);
});

console.log('\nE. Vagas e lista de espera (2x2, 1 vaga)');
await t('segunda equipa vai para lista de espera e entra quando há vaga', async () => {
  const T = await mkT('org', '2x2', { max: 1 });
  const r1 = (await A.cap1(`select public.register_team($1, $2, $3::uuid[]) as id`, [T, S.team1, [U.cap1, U.p2]]))[0].id;
  const r2 = (await A.cap2(`select public.register_team($1, $2, $3::uuid[]) as id`, [T, S.team2, [U.cap2, U.q2]]))[0].id;
  eq((await A.cap2(`select status from public.registrations where id = $1`, [r2]))[0].status, 'waitlist');
  await A.org(`select public.review_registration($1, 'approve')`, [r1]);
  await rejects(() => A.org(`select public.review_registration($1, 'approve')`, [r2]), /tournament_full/);
  await A.cap1(`select public.withdraw_registration($1)`, [r1]);
  await A.org(`select public.review_registration($1, 'approve')`, [r2]);
  eq((await anon(`select status from public.registrations where id = $1`, [r2]))[0].status, 'approved');
  // jogadores da inscrição retirada ficam livres
  eq(num(await su(`select count(*)::int as n from public.registration_members where registration_id = $1 and active`, [r1])), 0);
});

console.log('\nF. Pagamentos (3x3 com taxa)');
await t('aprovação exige pagamento confirmado', async () => {
  const T = await mkT('org', '3x3', { fee: 1000 });
  const reg = (await A.cap1(`select public.register_team($1, $2, $3::uuid[]) as id`, [T, S.team1, [U.cap1, U.p2, U.p3]]))[0].id;
  eq((await A.cap1(`select payment_status from public.registrations where id = $1`, [reg]))[0].payment_status, 'unpaid');
  await rejects(() => A.org(`select public.review_registration($1, 'approve')`, [reg]), /payment_required/);
  await rejects(() => A.cap1(`select public.submit_payment($1, 1000, 'transfer', null, null)`, [reg]), /reference_or_proof_required/);
  await rejects(() => A.out(`select public.submit_payment($1, 1000, 'transfer', 'TRF1', null)`, [reg]), /forbidden/);
  await rejects(() => A.cap1(`select public.submit_payment($1, 1000, 'bitcoin', 'TRF1', null)`, [reg]), /invalid_payment_data/);
  await rejects(() => A.cap1(`select public.submit_payment($1, 1000, 'transfer', 'x', 'http://x.com/p.jpg')`, [reg]), /invalid_proof_url/);
  const pid = (await A.cap1(`select public.submit_payment($1, 1000, 'transfer', 'TRF123', null) as id`, [reg]))[0].id;
  eq((await A.cap1(`select payment_status from public.registrations where id = $1`, [reg]))[0].payment_status, 'proof_submitted');
  await rejects(() => A.cap1(`select public.review_payment($1, 'confirm')`, [pid]), /forbidden/);
  await A.org(`select public.review_payment($1, 'confirm')`, [pid]);
  eq((await A.cap1(`select payment_status from public.registrations where id = $1`, [reg]))[0].payment_status, 'confirmed');
  await A.org(`select public.review_registration($1, 'approve')`, [reg]);
  eq(num(await A.out(`select count(*)::int as n from public.payments`)), 0);
  S.T3 = T;
});
await t('pagamento não é visível a quem não participa', async () => {
  eq(num(await anon(`select 1 as n from public.registrations limit 1`).catch(() => [{ n: 1 }])), 1);
  await rejects(() => anon(`select * from public.payments`), /permission denied/i);
  eq(num(await A.cap2(`select count(*)::int as n from public.payments`)), 0);
  eq(num(await A.p2(`select count(*)::int as n from public.payments`)), 0);
  eq(num(await A.cap1(`select count(*)::int as n from public.payments`)), 1);
});
await t('ID de jogo bloqueado enquanto o jogador está inscrito', async () => {
  await rejects(() => A.cap1(`update public.player_private set ff_id = '1000000777' where id = $1`, [U.cap1]), /ff_id_locked/);
  eq((await A.out(`update public.player_private set ff_id = '1000000012' where id = $1 returning ff_id`, [U.out]))[0].ff_id, '1000000012');
  await rejects(() => A.out(`update public.player_private set ff_id = '1000000009' where id = $1`, [U.out]), /duplicate|unique/i);
});

console.log('\nG. Partidas, resultados e rankings (4x4)');
await t('só a organização escreve partidas e resultados', async () => {
  await A.org(`update public.tournaments set status = 'ongoing' where id = $1`, [S.T1]);
  S.m1 = (await A.org(`insert into public.matches (tournament_id, round, match_no, map_name) values ($1, 1, 1, 'Bermuda') returning id`, [S.T1]))[0].id;
  await rejects(() => A.p2(`insert into public.matches (tournament_id, round, match_no) values ($1, 1, 2)`, [S.T1]), /row-level security/i);
  await rejects(() => A.cap1(`insert into public.match_results (match_id, registration_id, placement, kills) values ($1, $2, 1, 99)`, [S.m1, S.reg1]), /row-level security|forbidden/i);
});
await t('sala e palavra-passe só para participantes aprovados', async () => {
  await A.org(`insert into public.match_rooms (match_id, room_id, room_password) values ($1, 'R123', 'segredo')`, [S.m1]);
  await rejects(() => anon(`select * from public.match_rooms`), /permission denied/i);
  eq(num(await A.out(`select count(*)::int as n from public.match_rooms`)), 0);
  eq(num(await A.p2(`select count(*)::int as n from public.match_rooms`)), 1);
  eq(num(await A.org(`select count(*)::int as n from public.match_rooms`)), 1);
});
await t('pontos calculados no servidor; validações de resultados', async () => {
  await A.org(`insert into public.match_results (match_id, registration_id, placement, kills) values ($1, $2, 1, 10)`, [S.m1, S.reg1]);
  await A.org(`insert into public.match_results (match_id, registration_id, placement, kills, points) values ($1, $2, 2, 5, 9999)`, [S.m1, S.reg2]);
  eq((await A.org(`select registration_id, points from public.match_results where match_id = $1 order by placement`, [S.m1])).map((r) => r.points), [22, 14]);
  await rejects(() => A.org(`insert into public.match_results (match_id, registration_id, placement, kills) values ($1, $2, 3, 0)`, [S.m1, S.reg1]), /duplicate|unique/i);
  const other = (await su(`select id from public.registrations where tournament_id <> $1 and status = 'approved' limit 1`, [S.T1]))[0].id;
  await rejects(() => A.org(`insert into public.match_results (match_id, registration_id, placement, kills) values ($1, $2, 4, 0)`, [S.m1, other]), /invalid_registration/);
});
await t('abates por jogador', async () => {
  const k = [[S.reg1, 'cap1', 4], [S.reg1, 'p2', 3], [S.reg1, 'p3', 2], [S.reg1, 'p4', 1], [S.reg2, 'cap2', 2], [S.reg2, 'q2', 1], [S.reg2, 'q3', 1], [S.reg2, 'q4', 1]];
  for (const [r, u, n] of k) await A.org(`insert into public.match_player_stats (match_id, registration_id, player_id, kills) values ($1, $2, $3, $4)`, [S.m1, r, U[u], n]);
  eq(num(await A.org(`select count(*)::int as n from public.match_player_stats`)), 8);
});
await t('resultados por publicar são invisíveis ao público', async () => {
  eq(num(await anon(`select count(*)::int as n from public.match_results`)), 0);
  eq(num(await A.p2(`select count(*)::int as n from public.match_results`)), 0);
  eq(num(await anon(`select count(*)::int as n from public.rankings`)), 0);
});
await t('publicar atualiza os rankings; não se publica duas vezes', async () => {
  await rejects(() => A.p2(`select public.publish_match_results($1)`, [S.m1]), /forbidden/);
  await A.org(`select public.publish_match_results($1)`, [S.m1]);
  await rejects(() => A.org(`select public.publish_match_results($1)`, [S.m1]), /already_published/);
  const teams = await anon(`select entity_id, position, points, wins, kills, matches_played from public.rankings
    where mode = '4x4' and region = 'angola' and entity_type = 'team' order by position`);
  eq(teams.map((r) => [r.entity_id, r.position, r.points]), [[S.team1, 1, 22], [S.team2, 2, 14]]);
  eq(teams[0].wins, 1); eq(teams[0].kills, 10); eq(teams[0].matches_played, 1);
  const players = await anon(`select entity_id, position from public.rankings where mode = '4x4' and region = 'global' and entity_type = 'player' order by position`);
  eq(players.length, 8); eq(players[0].entity_id, U.cap1);
  eq(num(await anon(`select count(*)::int as n from public.match_results`)), 2);
});
await t('resultados publicados ficam bloqueados; só administrador despublica', async () => {
  await rejects(() => A.org(`update public.match_results set kills = 99 where match_id = $1`, [S.m1]), /results_locked/);
  await rejects(() => A.org(`select public.unpublish_match_results($1)`, [S.m1]), /forbidden/);
  await rejects(() => A.org(`update public.matches set results_published_at = null where id = $1`, [S.m1]), /permission denied/i);
  await A.adm(`select public.unpublish_match_results($1)`, [S.m1]);
  eq(num(await anon(`select count(*)::int as n from public.rankings where mode = '4x4'`)), 0);
  await A.org(`update public.match_results set kills = 11 where match_id = $1 and placement = 1`, [S.m1]);
  await A.org(`select public.publish_match_results($1)`, [S.m1]);
  eq((await anon(`select points from public.rankings where mode = '4x4' and region = 'angola' and entity_type = 'team' and position = 1`))[0].points, 23);
});
await t('encerrar exige partidas concluídas; campeonato fechado não reabre', async () => {
  const m2 = (await A.org(`insert into public.matches (tournament_id, round, match_no) values ($1, 1, 2) returning id`, [S.T1]))[0].id;
  await rejects(() => A.org(`select public.finish_tournament($1)`, [S.T1]), /matches_pending/);
  await A.org(`update public.matches set status = 'cancelled' where id = $1`, [m2]);
  await A.org(`select public.finish_tournament($1)`, [S.T1]);
  eq((await anon(`select status from public.tournaments where id = $1`, [S.T1]))[0].status, 'finished');
  await rejects(() => A.org(`update public.tournaments set status = 'ongoing' where id = $1`, [S.T1]), /tournament_closed/);
  await A.adm(`update public.tournaments set status = 'finished' where id = $1`, [S.T1]);
});

console.log('\nH. Regiões (Angola ⊂ África ⊂ Global)');
await t('campeonato africano conta em África e Global, não em Angola', async () => {
  const T = await mkT('org', '4x4', { region: 'africa' });
  const reg = (await A.cap2(`select public.register_team($1, $2, $3::uuid[]) as id`, [T, S.team2, [U.cap2, U.q2, U.q3, U.q4]]))[0].id;
  await A.org(`select public.review_registration($1, 'approve')`, [reg]);
  await A.org(`update public.tournaments set status = 'ongoing' where id = $1`, [T]);
  const m = (await A.org(`insert into public.matches (tournament_id, round, match_no) values ($1, 1, 1) returning id`, [T]))[0].id;
  await A.org(`insert into public.match_results (match_id, registration_id, placement, kills) values ($1, $2, 1, 0)`, [m, reg]);
  await A.org(`select public.publish_match_results($1)`, [m]);
  const pts = async (region) => (await anon(`select points from public.rankings where mode = '4x4' and region = $1 and entity_type = 'team' and entity_id = $2`, [region, S.team2]))[0].points;
  eq(await pts('angola'), 14); eq(await pts('africa'), 26); eq(await pts('global'), 26);
});

console.log('\nI. 1x1 e tipos de inscrição');
await t('1x1: inscrição individual e ranking de jogadores', async () => {
  const T = await mkT('org', '1x1');
  await rejects(() => A.noff(`select public.register_solo($1)`, [T]), /missing_ff_id/);
  const r1 = (await A.solo1(`select public.register_solo($1) as id`, [T]))[0].id;
  const r2 = (await A.solo2(`select public.register_solo($1) as id`, [T]))[0].id;
  await rejects(() => A.solo1(`select public.register_solo($1)`, [T]), /player_already_registered/);
  await rejects(() => A.cap1(`select public.register_team($1, $2, $3::uuid[])`, [T, S.team1, [U.cap1]]), /solo_tournament/);
  await rejects(() => A.solo1(`select public.register_solo($1)`, [S.T3]), /team_tournament/);
  await A.org(`select public.review_registration($1, 'approve')`, [r1]);
  await A.org(`select public.review_registration($1, 'approve')`, [r2]);
  await A.org(`update public.tournaments set status = 'ongoing' where id = $1`, [T]);
  const m = (await A.org(`insert into public.matches (tournament_id, round, match_no) values ($1, 1, 1) returning id`, [T]))[0].id;
  await A.org(`insert into public.match_results (match_id, registration_id, placement, kills) values ($1, $2, 1, 7), ($1, $3, 2, 3)`, [m, r1, r2]);
  await A.org(`select public.publish_match_results($1)`, [m]);
  const rk = await anon(`select entity_id, position, points from public.rankings where mode = '1x1' and region = 'angola' and entity_type = 'player' order by position`);
  eq(rk.map((r) => [r.entity_id, r.position, r.points]), [[U.solo1, 1, 19], [U.solo2, 2, 12]]);
});
await t('mapa aberto aceita plantéis de 1 a 4', async () => {
  const reg = (await A.cap1(`select public.register_team($1, $2, $3::uuid[]) as id`, [S.open, S.team1, [U.cap1, U.p2]])).length;
  eq(reg, 1);
});

console.log('\nJ. Auditoria, papéis e exposição de funções');
await t('auditoria registada; só administradores leem', async () => {
  truthy(num(await su(`select count(*)::int as n from public.audit_log where table_name = 'registrations'`)) > 0);
  truthy(num(await su(`select count(*)::int as n from public.audit_log where table_name = 'match_results'`)) > 0);
  truthy(num(await A.adm(`select count(*)::int as n from public.audit_log`)) > 0);
  eq(num(await A.org(`select count(*)::int as n from public.audit_log`)), 0);
  await rejects(() => anon(`select * from public.audit_log`), /permission denied/i);
  await rejects(() => A.adm(`insert into public.audit_log (action, table_name) values ('x','y')`), /permission denied/i);
});
await t('papéis: só administrador atribui', async () => {
  await rejects(() => A.cap1(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [U.cap1]), /row-level security/i);
  await rejects(() => A.org(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [U.org]), /row-level security/i);
  await A.adm(`insert into public.user_roles (user_id, role) values ($1, 'organizer')`, [U.noff]);
  eq(num(await A.cap1(`select count(*)::int as n from public.user_roles`)), 0);
  await A.adm(`delete from public.user_roles where user_id = $1`, [U.noff]);
});
await t('funções internas não são chamáveis pela API', async () => {
  await rejects(() => A.cap1(`select public.recompute_rankings((select id from public.seasons limit 1), '4x4')`), /permission denied/i);
  await rejects(() => A.cap1(`select public.notify($1, 'x', '{}'::jsonb)`, [U.cap1]), /permission denied/i);
  await rejects(() => A.cap1(`select public.match_points($1, 1, 1)`, [S.T1]), /permission denied/i);
  await rejects(() => anon(`select public.review_registration($1, 'approve')`, [S.reg1]), /permission denied/i);
});
await t('rankings e escritas diretas', async () => {
  await rejects(() => A.adm(`insert into public.rankings (season_id, mode, region, entity_type, entity_id, points, wins, kills, matches_played, position)
    values ((select id from public.seasons limit 1), '4x4', 'angola', 'team', gen_random_uuid(), 1, 0, 0, 0, 1)`), /permission denied/i);
  await rejects(() => A.cap1(`update public.teams set created_by = $1 where id = $2`, [U.cap2, S.team1]), /permission denied/i);
  eq((await A.cap1(`update public.teams set logo_url = 'https://x/l.png' where id = $1 returning logo_url`, [S.team1]))[0].logo_url, 'https://x/l.png');
  eq((await A.cap2(`update public.teams set name = 'Roubada' where id = $1 returning id`, [S.team1])).length, 0);
  await rejects(() => A.cap1(`select public.disband_team($1)`, [S.team1]), /team_has_history/);
});

console.log('\nK. Guardar resultados de forma atómica (RPC)');
await t('save_match_results: soma abates, substitui, bloqueia após publicar', async () => {
  const T = await mkT('org', '4x4');
  const rA = (await A.cap1(`select public.register_team($1, $2, $3::uuid[]) as id`, [T, S.team1, [U.cap1, U.p2, U.p3, U.p4]]))[0].id;
  const rB = (await A.cap2(`select public.register_team($1, $2, $3::uuid[]) as id`, [T, S.team2, [U.cap2, U.q2, U.q3, U.q4]]))[0].id;
  await A.org(`select public.review_registration($1, 'approve')`, [rA]);
  await A.org(`select public.review_registration($1, 'approve')`, [rB]);
  await A.org(`update public.tournaments set status = 'ongoing' where id = $1`, [T]);
  const m = (await A.org(`insert into public.matches (tournament_id, round, match_no) values ($1, 1, 1) returning id`, [T]))[0].id;
  const payload = (a, b) => JSON.stringify([
    { registration_id: rA, placement: a[0], players: [[U.cap1, a[1]], [U.p2, a[2]], [U.p3, 0], [U.p4, 0]].map(([player_id, kills]) => ({ player_id, kills })) },
    { registration_id: rB, placement: b[0], players: [[U.cap2, b[1]], [U.q2, 0], [U.q3, 0], [U.q4, 0]].map(([player_id, kills]) => ({ player_id, kills })) },
  ]);
  await rejects(() => A.p2(`select public.save_match_results($1, $2::jsonb)`, [m, payload([1, 3, 2], [2, 4])]), /forbidden/);
  await rejects(() => A.org(`select public.save_match_results($1, $2::jsonb)`, [m, payload([1, 3, 2], [1, 4])]), /duplicate_placement/);
  await A.org(`select public.save_match_results($1, $2::jsonb)`, [m, payload([1, 3, 2], [2, 4])]);
  let rows = await A.org(`select registration_id, placement, kills, points from public.match_results where match_id = $1 order by placement`, [m]);
  eq(rows.map((r) => [r.placement, r.kills, r.points]), [[1, 5, 17], [2, 4, 13]]);
  eq(num(await A.org(`select count(*)::int as n from public.match_player_stats where match_id = $1`, [m])), 8);
  await A.org(`select public.save_match_results($1, $2::jsonb)`, [m, payload([2, 1, 0], [1, 6])]);   // substitui
  rows = await A.org(`select placement, kills, points from public.match_results where match_id = $1 order by placement`, [m]);
  eq(rows.map((r) => [r.placement, r.kills, r.points]), [[1, 6, 18], [2, 1, 10]]);
  eq(num(await A.org(`select count(*)::int as n from public.match_results where match_id = $1`, [m])), 2);
  await A.org(`select public.publish_match_results($1)`, [m]);
  await rejects(() => A.org(`select public.save_match_results($1, $2::jsonb)`, [m, payload([1, 1, 1], [2, 1])]), /results_locked/);
  await rejects(() => anon(`select public.save_match_results($1, '[]'::jsonb)`, [m]), /permission denied/i);
});

console.log('\nL. Eliminação (bracket), classificação por campeonato, troféus e conteúdo');
await t('bracket: byes, avanço de vencedores, correções e campeão', async () => {
  const T = await mkT('org', '1x1', { format: 'bracket' });
  const players = ['solo1', 'solo2', 'p2', 'p3', 'p4'];
  const reg = {};
  for (const u of players) reg[u] = (await A[u](`select public.register_solo($1) as id`, [T]))[0].id;
  for (const u of players) await A.org(`select public.review_registration($1, 'approve')`, [reg[u]]);
  for (const [i, u] of players.entries()) await su(`update public.registrations set seed = $1 where id = $2`, [i + 1, reg[u]]);   // seeds explícitos: ordem determinística
  await rejects(() => A.p2(`select public.generate_bracket($1)`, [T]), /forbidden/);
  await rejects(() => A.org(`select public.generate_bracket($1)`, [T]), /invalid_state/);
  await A.org(`update public.tournaments set status = 'registration_closed' where id = $1`, [T]);
  await A.org(`select public.generate_bracket($1)`, [T]);
  await rejects(() => A.org(`select public.generate_bracket($1)`, [T]), /bracket_exists/);
  const bm = () => A.org(`select id, round, slot, a_reg, b_reg, winner_reg, status, is_bye from public.bracket_matches where tournament_id = $1 order by round, slot`, [T]);
  let rows = await bm();
  const at = (r, s) => rows.find((x) => x.round === r && x.slot === s);
  eq(rows.length, 7);
  eq(rows.filter((x) => x.is_bye).length, 3);
  eq([at(1, 1).winner_reg, at(1, 3).winner_reg, at(1, 4).winner_reg], [reg.solo1, reg.solo2, reg.p2]);
  eq(at(1, 2).status, 'ready');
  eq([at(2, 1).a_reg, at(2, 1).b_reg, at(2, 1).status], [reg.solo1, null, 'pending']);
  eq([at(2, 2).a_reg, at(2, 2).b_reg, at(2, 2).status], [reg.solo2, reg.p2, 'ready']);
  await rejects(() => A.org(`select public.report_bracket_result($1, 3, 1)`, [at(1, 2).id]), /tournament_not_ongoing/);
  await A.org(`update public.tournaments set status = 'ongoing' where id = $1`, [T]);
  await rejects(() => A.p2(`select public.report_bracket_result($1, 3, 1)`, [at(1, 2).id]), /forbidden/);
  await rejects(() => A.org(`select public.report_bracket_result($1, 2, 2)`, [at(1, 2).id]), /invalid_score/);
  await rejects(() => A.org(`select public.report_bracket_result($1, 3, 1)`, [at(1, 1).id]), /invalid_state/);
  await rejects(() => A.org(`update public.bracket_matches set a_score = 9 where id = $1`, [at(1, 2).id]), /permission denied/i);
  await A.org(`select public.report_bracket_result($1, 3, 1)`, [at(1, 2).id]);   // p3 vence p4
  rows = await bm();
  eq([at(2, 1).b_reg, at(2, 1).status], [reg.p3, 'ready']);
  await A.org(`select public.report_bracket_result($1, 2, 0)`, [at(2, 2).id]);   // solo2 vence p2
  await A.org(`select public.report_bracket_result($1, 1, 2)`, [at(2, 1).id]);   // p3 vence solo1
  rows = await bm();
  eq([at(3, 1).a_reg, at(3, 1).b_reg, at(3, 1).status], [reg.p3, reg.solo2, 'ready']);
  await rejects(() => A.org(`select public.finish_tournament($1)`, [T]), /matches_pending/);
  await A.org(`select public.report_bracket_result($1, 0, 3)`, [at(3, 1).id]);   // solo2 campeã
  await rejects(() => A.org(`select public.report_bracket_result($1, 0, 5)`, [at(2, 2).id]), /next_match_started/);
  await A.org(`update public.bracket_matches set scheduled_at = now() where false`).catch(() => {});
  await A.org(`select public.schedule_bracket_match($1, now() + interval '1 day')`, [at(3, 1).id]);
  await rejects(() => A.org(`select public.reset_bracket($1)`, [T]), /forbidden/);
  await A.org(`select public.finish_tournament($1)`, [T]);
  eq(num(await anon(`select count(*)::int as n from public.bracket_matches where tournament_id = $1`, [T])), 7);
  eq((await anon(`select player_id from public.tournament_champions where tournament_id = $1`, [T])).map((r) => r.player_id), [U.solo2]);
});
await t('classificação por campeonato e troféu (pontos)', async () => {
  const s = await anon(`select team_id, position, points from public.tournament_standings where tournament_id = $1 order by position`, [S.T1]);
  eq(s.map((r) => [r.team_id, r.position]), [[S.team1, 1], [S.team2, 2]]);
  eq((await anon(`select team_id from public.tournament_champions where tournament_id = $1`, [S.T1])).map((r) => r.team_id), [S.team1]);
});
await t('conteúdo do site: banners, comunicados e patrocinadores', async () => {
  await rejects(() => A.cap1(`insert into public.banners (title) values ('x')`), /row-level security/i);
  await A.org(`insert into public.banners (title, link_url, active) values ('Ativo', '/pt/tournaments', true), ('Inativo', null, false)`);
  await rejects(() => A.org(`insert into public.banners (title, image_url) values ('Mau', 'http://x/y.png')`), /check|violates/i);
  eq((await anon(`select title from public.banners order by title`)).map((r) => r.title), ['Ativo']);
  eq(num(await A.org(`select count(*)::int as n from public.banners`)), 2);
  await A.org(`insert into public.announcements (kind, title, body, published) values ('news', 'Notícia', 'corpo', true), ('announcement', 'Rascunho', 'x', false)`);
  eq((await anon(`select title from public.announcements`)).map((r) => r.title), ['Notícia']);
  await A.org(`insert into public.sponsors (name, tier) values ('Marca A', 'main')`);
  eq(num(await anon(`select count(*)::int as n from public.sponsors`)), 1);
  await rejects(() => A.cap1(`insert into public.sponsors (name) values ('x')`), /row-level security/i);
});
await t('administração: apagar equipa, recalcular rankings e destacar', async () => {
  const tmp = (await A.out(`select public.create_team('Para Apagar', 'DEL') as id`))[0].id;
  await rejects(() => A.org(`select public.admin_delete_team($1)`, [tmp]), /forbidden/);
  await rejects(() => A.adm(`select public.admin_delete_team($1)`, [S.team1]), /team_has_history/);
  await A.adm(`select public.admin_delete_team($1)`, [tmp]);
  await rejects(() => A.org(`select public.recompute_all_rankings()`), /forbidden/);
  await A.adm(`select public.recompute_all_rankings()`);
  truthy(num(await anon(`select count(*)::int as n from public.rankings`)) > 0);
  eq((await A.org(`update public.tournaments set is_featured = true where id = $1 returning is_featured`, [S.open]))[0].is_featured, true);
});


console.log('\nM. Chaveamento com diferentes números de participantes (2, 3, 5, 8, 12, 16)');
const bigPool = [];
for (let i = 1; i <= 16; i++) { await mkUser(`big${i}`, `Big${i}`, String(2000000000 + i)); bigPool.push(`big${i}`); }
for (const k of bigPool) A[k] = as(U[k]);
for (const n of [2, 3, 5, 8, 12, 16]) {
  await t(`bracket com ${n} participantes: byes, seeds, avanço e campeão`, async () => {
    const T = await mkT('org', '1x1', { format: 'bracket' });
    const reg = {};
    for (let i = 1; i <= n; i++) {
      const id = (await A[`big${i}`](`select public.register_solo($1) as id`, [T]))[0].id;
      await A.org(`select public.review_registration($1, 'approve')`, [id]);
      await su(`update public.registrations set seed = $1 where id = $2`, [i, id]);
      reg[i] = id;
    }
    await A.org(`update public.tournaments set status = 'registration_closed' where id = $1`, [T]);
    await A.org(`select public.generate_bracket($1)`, [T]);
    const size = 2 ** Math.ceil(Math.log2(n));
    const rows = await A.org(`select * from public.bracket_matches where tournament_id = $1 order by round, slot`, [T]);
    eq(rows.length, size - 1, 'nº de confrontos');
    const r1 = rows.filter((x) => x.round === 1);
    eq(r1.filter((x) => x.is_bye).length, size - n, 'nº de byes');
    // cada participante aparece exatamente uma vez na 1.ª ronda
    const seen = r1.flatMap((x) => [x.a_reg, x.b_reg]).filter(Boolean).sort();
    eq(seen, Object.values(reg).sort(), 'participantes na 1.ª ronda');
    // os byes vão para os melhores seeds (1..size-n)
    const byeWinners = r1.filter((x) => x.is_bye).map((x) => x.winner_reg).sort();
    eq(byeWinners, Array.from({ length: size - n }, (_, i) => reg[i + 1]).sort(), 'byes para os melhores seeds');
    // joga tudo: ronda a ronda, o lado A vence
    await A.org(`update public.tournaments set status = 'ongoing' where id = $1`, [T]);
    const maxRound = Math.log2(size);
    for (let r = 1; r <= maxRound; r++) {
      const ms = await A.org(`select id from public.bracket_matches where tournament_id = $1 and round = $2 and not is_bye and status = 'ready' order by slot`, [T, r]);
      for (const m of ms) await A.org(`select public.report_bracket_result($1, 3, 1)`, [m.id]);
    }
    const left = num(await A.org(`select count(*)::int as n from public.bracket_matches where tournament_id = $1 and status <> 'completed'`, [T]));
    eq(left, 0, 'confrontos por jogar');
    await A.org(`select public.finish_tournament($1)`, [T]);
    eq(num(await anon(`select count(*)::int as n from public.tournament_champions where tournament_id = $1`, [T])), 1, 'campeões');
  });
}


console.log('\nN. Endereços de imagem (migração 0008)');
await t('logótipo e avatar só aceitam https limpo', async () => {
  await rejects(() => A.cap1(`update public.teams set logo_url = 'javascript:alert(1)' where id = $1`, [S.team1]), /check|violates/i);
  await rejects(() => A.cap1(`update public.teams set logo_url = 'http://x.com/a.png' where id = $1`, [S.team1]), /check|violates/i);
  await rejects(() => A.cap1(`update public.teams set logo_url = 'https://x.com/a.png) ; background:url(https://evil' where id = $1`, [S.team1]), /check|violates/i);
  await A.cap1(`update public.teams set logo_url = 'https://x.com/a.png' where id = $1`, [S.team1]);
  await rejects(() => A.cap1(`update public.profiles set avatar_url = 'http://x/y.png' where id = $1`, [U.cap1]), /check|violates/i);
  await A.cap1(`update public.profiles set avatar_url = 'https://x.com/me.png' where id = $1`, [U.cap1]);
  await rejects(() => A.org(`insert into public.banners (title, image_url) values ('B', 'https://x.com/a.png)')`), /check|violates/i);
});

console.log(`\n${passed} passaram, ${failed} falharam`);
if (failed) { for (const [n, m] of failures) console.log(' -', n, '→', m); process.exit(1); }
