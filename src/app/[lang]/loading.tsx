/** Aparece de imediato ao trocar de página, enquanto os dados chegam. */
export default function Loading() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-live="polite">
      <div className="grid gap-3">
        <div className="skeleton h-4 w-32" />
        <div className="skeleton h-10 w-2/3 max-w-md" />
        <div className="skeleton h-4 w-full max-w-sm" />
      </div>
      <div className="grid-cards">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-44" style={{ animation: 'shimmer 1.3s linear infinite' }} />
        ))}
      </div>
    </div>
  );
}
