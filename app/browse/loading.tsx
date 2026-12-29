// Mirrors the Find a pro page: heading, search, category bar, card grid.
export default function Loading() {
  return (
    <div className="editorial min-h-screen bg-canvas animate-pulse">
      <div className="h-16 border-b border-border" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 md:pt-20">
        <div className="h-14 w-72 md:mx-auto rounded-input bg-surface-alt" />
        <div className="h-14 md:h-16 max-w-[37rem] md:mx-auto mt-16 rounded-full bg-surface-alt" />
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5 lg:gap-6 mt-24">
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-[12.5rem] rounded-panel bg-surface-alt" />)}
        </div>
      </div>
    </div>
  );
}
