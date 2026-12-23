/** Troféu desenhado em SVG (substitui o emoji). */
export default function Trophy({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={`text-violet-soft ${className}`} aria-hidden="true">
      <path d="M9 4h14v8a7 7 0 0 1-14 0V4Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M9 7H4v2a5 5 0 0 0 5 5M23 7h5v2a5 5 0 0 1-5 5" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M16 19v5M10 28h12M12 24h8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
