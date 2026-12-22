import { getDict } from '@/lib/i18n';
import { getLang, type Params } from '@/lib/page';
import { LEGAL } from '@/lib/legal';
import { PageHead } from '@/components/ui';

export async function generateMetadata({ params }: { params: Params }) {
  return { title: LEGAL.privacy[await getLang(params)].title };
}

export default async function Page({ params }: { params: Params }) {
  const lang = await getLang(params);
  const doc = LEGAL.privacy[lang];
  const t = getDict(lang);
  return (
    <div>
      <PageHead title={doc.title} lead={doc.intro} />
      <div className="stack max-w-3xl">
        {doc.sections.map((s) => (
          <section key={s.h} className="card">
            <h2 className="text-xl">{s.h}</h2>
            {s.p.map((p) => <p key={p} className="mt-2 max-w-[65ch]">{p}</p>)}
          </section>
        ))}
        <p className="muted text-sm">{t.footer.updated}: {doc.updated}</p>
      </div>
    </div>
  );
}
