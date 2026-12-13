/**
 * Band-for-band skeleton of the real page: sub-bar, tab strip, then the
 * Kërkesat tab — queue, upcoming and history on the left, the register form and
 * "Sot në pushim" on the right.
 */
export default function Loading() {
  return (
    <div className="animate-pulse space-y-6 pb-24 md:pb-8" aria-hidden>
      {/* Sub-bar */}
      <div className="-mx-4 border-b border-line bg-white px-4 py-4 md:-mx-8 md:px-8">
        <div className="h-6 w-44 rounded bg-line" />
      </div>

      {/* Tabs */}
      <div className="flex gap-6 border-b border-line pb-2.5">
        {[72, 70, 64, 72].map((w, i) => (
          <div key={i} className="h-4 rounded bg-fill-hover" style={{ width: w }} />
        ))}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <div className="h-48 rounded-xl border border-line bg-white" />
          <div className="h-40 rounded-xl border border-line bg-white" />
          <div className="h-[76px] rounded-xl border border-line bg-white" />
          <div className="h-[320px] rounded-xl border border-line bg-white" />
        </div>
        <div className="space-y-6">
          <div className="h-[460px] rounded-xl border border-line bg-white" />
          <div className="h-40 rounded-xl border border-line bg-white" />
        </div>
      </div>
    </div>
  );
}
