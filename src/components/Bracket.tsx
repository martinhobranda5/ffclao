'use client';

import Trophy from './Trophy';
import { useState, type ReactNode } from 'react';

export interface BSide { reg: string; name: string; logo: string | null; tag: string }
export interface BMatch {
  id: string;
  round: number;
  slot: number;
  a: BSide | null;
  b: BSide | null;
  aScore: number | null;
  bScore: number | null;
  winner: string | null;
  isBye: boolean;
  status: 'pending' | 'ready' | 'completed';
  when: string | null;
}
export interface BRound { round: number; label: string; matches: BMatch[] }
interface Labels { bye: string; tbd: string; followPath: string; final: string; champion: string; tagline: string }

const BOX = 176; // largura de cada caixa (px)
const JOIN = 32; // largura da ligação entre colunas (px)
const MID = 64; // espaço do "X" ao centro (px)
const clip = (c: number) =>
  `polygon(${c}px 0,calc(100% - ${c}px) 0,100% ${c}px,100% calc(100% - ${c}px),calc(100% - ${c}px) 100%,${c}px 100%,0 calc(100% - ${c}px),0 ${c}px)`;

/** Duas linhas (de cima e de baixo) que se juntam numa só, rumo à ronda seguinte. */
function Joiner({ d = 0 }: { d?: number }) {
  return (
    <div className="bk-in relative shrink-0" style={{ width: JOIN, ['--d' as string]: `${d}ms` }} aria-hidden="true">
      <span className="absolute left-0 top-1/4 h-0.5 w-1/2 bg-violet" />
      <span className="absolute left-0 top-3/4 h-0.5 w-1/2 bg-violet" />
      <span className="absolute left-1/2 top-1/4 h-1/2 w-0.5 -translate-x-1/2 bg-violet" />
      <span className="absolute right-0 top-1/2 h-0.5 w-1/2 bg-violet" />
    </div>
  );
}

function Chip({ children, width }: { children: ReactNode; width: number }) {
  return (
    <div style={{ width, clipPath: clip(10) }} className="shrink-0 bg-violet/80 p-0.5">
      <div style={{ clipPath: clip(9) }} className="bg-surface py-1.5 text-center font-label text-sm font-bold uppercase tracking-wider">
        {children}
      </div>
    </div>
  );
}

/**
 * Chave de eliminação em duas metades que convergem para a final (ao centro).
 * Cresce sozinha com o número de vagas (2, 4, 8, 16, 32…). Clicar numa equipa realça o seu percurso.
 */
export default function Bracket({ rounds, labels }: { rounds: BRound[]; labels: Labels }) {
  const [focus, setFocus] = useState<string | null>(null);
  const last = rounds.length;
  const get = (r: number, s: number) => rounds.find((x) => x.round === r)?.matches.find((m) => m.slot === s) ?? null;
  const roundLabel = (c: number) => rounds.find((x) => x.round === c + 1)?.label ?? '';

  /** Caixa de um participante: coluna c, posição i (a/b alternam dentro da partida da ronda c+1). */
  const box = (c: number, i: number) => {
    const m = get(c + 1, Math.floor(i / 2) + 1);
    const isA = i % 2 === 0;
    const p = m ? (isA ? m.a : m.b) : null;
    const score = m ? (isA ? m.aScore : m.bScore) : null;
    const won = !!p && m?.winner === p.reg;
    const lost = !!p && !!m?.winner && !won;
    const on = !!p && focus === p.reg;
    const faded = !p;
    return (
      <div style={{ width: BOX, filter: on ? 'drop-shadow(0 0 8px rgba(138,44,255,.85))' : undefined }}>
        <div style={{ clipPath: clip(8) }} className={`p-0.5 ${on ? 'bg-violet-soft' : faded ? 'bg-line' : 'bg-violet/80'}`}>
          {p ? (
            <button
              type="button"
              onClick={() => setFocus(on ? null : p.reg)}
              aria-pressed={on}
              title={labels.followPath}
              style={{ clipPath: clip(7) }}
              className={`flex h-9 w-full items-center gap-2 bg-surface px-2 text-left transition-colors hover:bg-surface2 ${won ? 'font-bold' : ''} ${lost ? 'text-muted' : ''}`}
            >
              {p.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.logo} alt="" width={24} height={24} className="size-6 shrink-0 rounded-sm object-cover" />
              ) : (
                <span className="grid size-6 shrink-0 place-items-center rounded-sm bg-surface2 text-[0.6rem] font-bold text-violet-soft" aria-hidden="true">{p.tag.slice(0, 3)}</span>
              )}
              <span className={`min-w-0 flex-1 truncate text-sm ${lost ? 'line-through decoration-1' : ''}`}>{p.name}</span>
              <span className="num w-5 text-right text-sm">{score ?? ''}</span>
            </button>
          ) : (
            <div style={{ clipPath: clip(7) }} className="flex h-9 items-center bg-surface px-3 text-sm italic text-muted">
              {m?.isBye && !isA ? labels.bye : labels.tbd}
            </div>
          )}
        </div>
      </div>
    );
  };

  const slot = (c: number, i: number, side: 'left' | 'right'): ReactNode => (
    <div key={`${c}-${i}`} className={`flex items-stretch ${side === 'right' ? 'flex-row-reverse' : ''}`}>
      {c > 0 && (
        <>
          <div className="flex flex-col justify-around">{slot(c - 1, 2 * i, side)}{slot(c - 1, 2 * i + 1, side)}</div>
          <Joiner d={c * 110 + 80} />
        </>
      )}
      <div className="bk-in flex items-center py-1.5" style={{ ['--d' as string]: `${c * 110}ms` }}>{box(c, i)}</div>
    </div>
  );

  const final = get(last, 1);
  if (!final) return null;
  const champion = final.winner ? (final.a?.reg === final.winner ? final.a : final.b) : null;
  const cols = Array.from({ length: Math.max(last - 1, 0) }, (_, c) => c);

  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-[#05040a]" role="group" aria-label="Bracket">
      <div aria-hidden="true" className="pointer-events-none absolute left-0 top-0 h-24 w-44 bg-gradient-to-br from-violet/70 to-transparent" style={{ clipPath: 'polygon(0 0,100% 0,0 100%)' }} />
      <div aria-hidden="true" className="pointer-events-none absolute bottom-0 right-0 h-24 w-44 bg-gradient-to-tl from-violet/70 to-transparent" style={{ clipPath: 'polygon(100% 0,100% 100%,0 100%)' }} />

      <div className="relative grid justify-items-center gap-1 px-4 pt-6 text-center">
        <svg width="44" height="30" viewBox="0 0 44 30" fill="none" className="text-violet" aria-hidden="true">
          <path d="M2 28 L6 8 L15 17 L22 2 L29 17 L38 8 L42 28 Z" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
        </svg>
        <p className="font-display text-4xl font-extrabold italic leading-none">FFCL<span className="text-violet">AO</span></p>
        <p className="font-label text-sm font-bold uppercase tracking-[0.5em] text-muted">Tournament bracket</p>
      </div>

      <div className="tablewrap !border-0 !bg-transparent">
        <div className="mx-auto w-max px-6 pb-6 pt-5">
          <div className="mb-3 flex items-center" style={{ gap: JOIN }}>
            {cols.map((c) => <Chip key={`l${c}`} width={BOX}>{roundLabel(c)}</Chip>)}
            <Chip width={BOX * 2 + MID}>{labels.final}</Chip>
            {[...cols].reverse().map((c) => <Chip key={`r${c}`} width={BOX}>{roundLabel(c)}</Chip>)}
          </div>

          <div className="flex items-center justify-center">
            {slot(last - 1, 0, 'left')}
            <div className="bk-pop grid place-items-center font-display text-5xl font-extrabold italic text-violet" style={{ width: MID, ['--d' as string]: '700ms' }} aria-hidden="true">✕</div>
            {slot(last - 1, 1, 'right')}
          </div>

          {champion && (
            <div className="bk-in mt-4 grid justify-items-center gap-1 text-center" style={{ ["--d" as string]: "900ms" }}>
              <Trophy size={44} className="bk-pop" />
              <span className="label">{labels.champion}</span>
              <b className="text-xl">{champion.name}</b>
            </div>
          )}
        </div>
      </div>

      <p className="relative pb-6 text-center font-label text-sm font-bold uppercase tracking-[0.4em] text-muted">{labels.tagline}</p>
    </div>
  );
}
