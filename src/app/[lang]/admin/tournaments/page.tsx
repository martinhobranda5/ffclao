import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getDict } from '@/lib/i18n';
import { getLang, type Params } from '@/lib/page';
import { fmtDate } from '@/lib/queries';
import { MODES, REGIONS, type Season, type Tournament } from '@/lib/types';
import ActionForm from '@/components/ActionForm';
import { Empty, PageHead, StatusPill } from '@/components/ui';
import { createTournament } from '../actions';

export default async function AdminTournaments({ params }: { params: Params }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  const supabase = await createClient();

  const [{ data }, { data: sRows }] = await Promise.all([
    supabase.from('tournaments').select('*').order('created_at', { ascending: false }).limit(100),
    supabase.from('seasons').select('*').order('starts_on', { ascending: false }),
  ]);
  const list = (data ?? []) as Tournament[];
  const seasons = (sRows ?? []) as Season[];

  return (
    <div className="grid gap-8">
      <PageHead title={t.admin.tournaments} />

      <section className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          {list.length === 0 ? (
            <Empty>{t.common.none}</Empty>
          ) : (
            <ul className="stack">
              {list.map((x) => (
                <li key={x.id} className="card flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <b>{x.name}</b>
                    <div className="muted text-sm">{t.modes[x.mode]} · {t.regions[x.region]} · {fmtDate(x.starts_at, lang)}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={x.status} label={t.tStatus[x.status]} />
                    <Link href={`/${lang}/admin/tournaments/${x.id}`} className="btn btn-ghost btn-sm">{t.admin.manage}</Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <h3 className="mb-3">{t.admin.newTournament}</h3>
          <ActionForm action={createTournament} submit={t.common.create}>
            <input type="hidden" name="lang" value={lang} />
            <div className="field">
              <label htmlFor="name">{t.admin.name}</label>
              <input id="name" name="name" required minLength={3} className="input" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                <label htmlFor="mode">{t.admin.mode}</label>
                <select id="mode" name="mode" className="input">{MODES.map((m) => <option key={m} value={m}>{t.modes[m]}</option>)}</select>
              </div>
              <div className="field">
                <label htmlFor="region">{t.admin.region}</label>
                <select id="region" name="region" className="input">{REGIONS.map((r) => <option key={r} value={r}>{t.regions[r]}</option>)}</select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                <label htmlFor="format">{t.site.format}</label>
                <select id="format" name="format" className="input">
                  <option value="bracket">{t.site.formatBracket}</option>
                  <option value="points">{t.site.formatPoints}</option>
                </select>
              </div>
              <label className="check self-end pb-2"><input type="checkbox" name="is_featured" /><span>{t.site.featuredF}</span></label>
            </div>
            <div className="field">
              <label htmlFor="season_id">{t.admin.season}</label>
              <select id="season_id" name="season_id" defaultValue={seasons.find((s) => s.is_current)?.id} className="input">
                {seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                <label htmlFor="starts_at">{t.admin.startsAt}</label>
                <input id="starts_at" name="starts_at" type="datetime-local" className="input" />
              </div>
              <div className="field">
                <label htmlFor="max_entries">{t.admin.maxEntries}</label>
                <input id="max_entries" name="max_entries" type="number" min={1} className="input" />
              </div>
              <div className="field">
                <label htmlFor="registration_opens_at">{t.admin.opensAt}</label>
                <input id="registration_opens_at" name="registration_opens_at" type="datetime-local" className="input" />
              </div>
              <div className="field">
                <label htmlFor="registration_closes_at">{t.admin.closesAt}</label>
                <input id="registration_closes_at" name="registration_closes_at" type="datetime-local" className="input" />
              </div>
              <div className="field">
                <label htmlFor="entry_fee_kz">{t.admin.entryFee}</label>
                <input id="entry_fee_kz" name="entry_fee_kz" type="number" min={0} defaultValue={0} className="input" />
              </div>
              <div className="field">
                <label htmlFor="prize_pool_kz">{t.admin.prizePool}</label>
                <input id="prize_pool_kz" name="prize_pool_kz" type="number" min={0} defaultValue={0} className="input" />
              </div>
            </div>
            <div className="field">
              <label htmlFor="description">{t.admin.description}</label>
              <textarea id="description" name="description" className="input" />
            </div>
            <div className="field">
              <label htmlFor="rules">{t.admin.rules}</label>
              <textarea id="rules" name="rules" className="input" />
            </div>
          </ActionForm>
        </div>
      </section>
    </div>
  );
}
