import { createClient } from '@/lib/supabase/server';
import { getDict } from '@/lib/i18n';
import { getLang, type Params } from '@/lib/page';
import type { Announcement, Banner, Sponsor } from '@/lib/types';
import ActionForm from '@/components/ActionForm';
import { Empty, PageHead } from '@/components/ui';
import { addAnnouncement, addBanner, addSponsor, deleteContent, toggleContent } from '../actions';

export default async function AdminContent({ params }: { params: Params }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  const s = t.site;
  const supabase = await createClient();
  const [b, a, sp] = await Promise.all([
    supabase.from('banners').select('*').order('sort_order').order('created_at', { ascending: false }),
    supabase.from('announcements').select('*').order('published_at', { ascending: false }).limit(50),
    supabase.from('sponsors').select('*').order('tier').order('sort_order'),
  ]);
  const banners = (b.data ?? []) as Banner[];
  const posts = (a.data ?? []) as Announcement[];
  const sponsors = (sp.data ?? []) as Sponsor[];

  const hid = (extra: Record<string, string>) => (
    <>
      <input type="hidden" name="lang" value={lang} />
      {Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
    </>
  );
  const localeSelect = (id: string) => (
    <div className="field">
      <label htmlFor={id}>{s.locale}</label>
      <select id={id} name="locale" className="input">
        <option value="all">{s.allLocales}</option><option value="pt">PT</option><option value="en">EN</option>
      </select>
    </div>
  );
  const row = (table: string, id: string, title: string, meta: string, toggles: { field: string; label: string; on: boolean }[]) => (
    <li key={id} className="card grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><b>{title}</b><div className="muted text-sm">{meta}</div></div>
        <ActionForm action={deleteContent} submit={s.delete} variant="danger" small inline>{hid({ table, id })}</ActionForm>
      </div>
      <div className="flex flex-wrap gap-2">
        {toggles.map((tg) => (
          <ActionForm key={tg.field} action={toggleContent} submit={`${tg.label}: ${tg.on ? '✓' : '✗'}`} variant="ghost" small inline>
            {hid({ table, id, field: tg.field, value: String(!tg.on) })}
          </ActionForm>
        ))}
      </div>
    </li>
  );

  return (
    <div className="grid gap-12">
      <PageHead title={s.content} />

      <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <h3 className="mb-3">{s.banners}</h3>
          {banners.length === 0 ? <Empty>{t.common.none}</Empty> : (
            <ul className="stack">{banners.map((x) => row('banners', x.id, x.title, `${x.locale.toUpperCase()} · #${x.sort_order}`, [{ field: 'active', label: s.active, on: x.active }]))}</ul>
          )}
        </div>
        <div className="card">
          <h3 className="mb-3">{s.add}: {s.banners}</h3>
          <ActionForm action={addBanner} submit={s.add}>
            {hid({})}
            <div className="field"><label htmlFor="b-title">{s.title}</label><input id="b-title" name="title" required className="input" /></div>
            <div className="field"><label htmlFor="b-sub">{s.subtitle}</label><input id="b-sub" name="subtitle" className="input" /></div>
            <div className="field"><label htmlFor="b-file">{s.uploadImage}</label><input id="b-file" name="image_file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="input" /></div>
            <div className="field"><label htmlFor="b-img">{s.imageUrl} ({s.orUrl})</label><input id="b-img" name="image_url" type="url" className="input" /></div>
            <div className="field"><label htmlFor="b-link">{s.linkUrl}</label><input id="b-link" name="link_url" className="input" /></div>
            <div className="field"><label htmlFor="b-cta">{s.ctaLabel}</label><input id="b-cta" name="cta_label" className="input" /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              {localeSelect('b-locale')}
              <div className="field"><label htmlFor="b-order">{s.order}</label><input id="b-order" name="sort_order" type="number" defaultValue={0} className="input" /></div>
            </div>
          </ActionForm>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <h3 className="mb-3">{s.annAndNews}</h3>
          {posts.length === 0 ? <Empty>{t.common.none}</Empty> : (
            <ul className="stack">
              {posts.map((x) => row('announcements', x.id, x.title, `${x.kind === 'news' ? s.kindNews : s.kindAnn} · ${x.locale.toUpperCase()}`, [
                { field: 'published', label: s.publishedF, on: x.published }, { field: 'pinned', label: s.pinned, on: x.pinned },
              ]))}
            </ul>
          )}
        </div>
        <div className="card">
          <h3 className="mb-3">{s.add}: {s.annAndNews}</h3>
          <ActionForm action={addAnnouncement} submit={s.add}>
            {hid({})}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                <label htmlFor="a-kind">{s.kind}</label>
                <select id="a-kind" name="kind" className="input"><option value="announcement">{s.kindAnn}</option><option value="news">{s.kindNews}</option></select>
              </div>
              {localeSelect('a-locale')}
            </div>
            <div className="field"><label htmlFor="a-title">{s.title}</label><input id="a-title" name="title" required className="input" /></div>
            <div className="field"><label htmlFor="a-body">{s.body}</label><textarea id="a-body" name="body" required rows={5} className="input" /></div>
            <label className="check"><input type="checkbox" name="pinned" /><span>{s.pinnedF}</span></label>
          </ActionForm>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <h3 className="mb-3">{s.sponsorsAdmin}</h3>
          {sponsors.length === 0 ? <Empty>{t.common.none}</Empty> : (
            <ul className="stack">{sponsors.map((x) => row('sponsors', x.id, x.name, `${x.tier === 'main' ? s.tierMain : s.tierPartner} · #${x.sort_order}`, [{ field: 'active', label: s.active, on: x.active }]))}</ul>
          )}
        </div>
        <div className="card">
          <h3 className="mb-3">{s.add}: {s.sponsorsAdmin}</h3>
          <ActionForm action={addSponsor} submit={s.add}>
            {hid({})}
            <div className="field"><label htmlFor="s-name">{s.name}</label><input id="s-name" name="name" required className="input" /></div>
            <div className="field"><label htmlFor="s-file">{s.uploadImage}</label><input id="s-file" name="logo_file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="input" /></div>
            <div className="field"><label htmlFor="s-logo">{s.logoUrl} ({s.orUrl})</label><input id="s-logo" name="logo_url" type="url" className="input" /></div>
            <div className="field"><label htmlFor="s-link">{s.linkUrl}</label><input id="s-link" name="link_url" type="url" className="input" /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                <label htmlFor="s-tier">{s.tier}</label>
                <select id="s-tier" name="tier" className="input"><option value="partner">{s.tierPartner}</option><option value="main">{s.tierMain}</option></select>
              </div>
              <div className="field"><label htmlFor="s-order">{s.order}</label><input id="s-order" name="sort_order" type="number" defaultValue={0} className="input" /></div>
            </div>
          </ActionForm>
        </div>
      </section>
    </div>
  );
}
