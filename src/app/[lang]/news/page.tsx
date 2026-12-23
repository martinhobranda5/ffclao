import { createPublicClient } from '@/lib/supabase/public';
import { getDict } from '@/lib/i18n';
import { getLang, type Params } from '@/lib/page';
import { fmtDate } from '@/lib/queries';
import type { Announcement } from '@/lib/types';
import { Empty, PageHead } from '@/components/ui';

export async function generateMetadata({ params }: { params: Params }) {
  return { title: getDict(await getLang(params)).site.news };
}

export default async function News({ params }: { params: Params }) {
  const lang = await getLang(params);
  const t = getDict(lang);
  const supabase = createPublicClient();
  const { data } = await supabase
    .from('announcements').select('*').eq('published', true).in('locale', ['all', lang])
    .order('pinned', { ascending: false }).order('published_at', { ascending: false }).limit(60);
  const posts = (data ?? []) as Announcement[];
  return (
    <div>
      <PageHead title={t.site.news} lead={t.site.newsLead} />
      {posts.length === 0 ? (
        <Empty>{t.site.noNews}</Empty>
      ) : (
        <ul className="stack max-w-3xl">
          {posts.map((p) => (
            <li key={p.id} className="card">
              <div className="flex flex-wrap items-center gap-2">
                {p.pinned && <span className="pill pill-violet">{t.site.pinned}</span>}
                <span className="label">{p.kind === 'news' ? t.site.kindNews : t.site.kindAnn} · {fmtDate(p.published_at, lang)}</span>
              </div>
              <h3 className="mt-1 text-xl">{p.title}</h3>
              <p className="mt-2 max-w-[65ch] whitespace-pre-line">{p.body}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
