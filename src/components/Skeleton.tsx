export function TripCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="animate-pulse rounded-[1.25rem] border border-[#e3ddcf] bg-white p-5 shadow-[0_12px_28px_rgba(17,17,17,0.06)]"
    >
      <div className="mb-4 flex items-start justify-between">
        <div className="h-11 w-11 rounded-2xl bg-[#ece7da]" />
        <div className="flex gap-1.5">
          <div className="h-5 w-14 rounded-full bg-[#ece7da]" />
          <div className="h-5 w-12 rounded-full bg-[#f5f2e8]" />
        </div>
      </div>
      <div className="h-5 w-3/4 rounded-lg bg-[#ece7da]" />
      <div className="mt-2.5 h-3.5 w-1/2 rounded bg-[#f5f2e8]" />
      <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3">
        <div className="h-3.5 w-16 rounded bg-[#f5f2e8]" />
        <div className="h-3.5 w-20 rounded bg-[#fff3c4]" />
      </div>
    </div>
  );
}

export function TabContentSkeleton() {
  return (
    <div aria-label="正在載入內容" className="animate-pulse space-y-4 p-5 sm:p-6">
      <div className="h-28 rounded-[1.25rem] bg-[#ece7da]/70" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="h-24 rounded-2xl bg-[#f5f2e8]" />
        <div className="h-24 rounded-2xl bg-[#f5f2e8]" />
      </div>
      <div className="h-40 rounded-2xl bg-[#f5f2e8]/80" />
    </div>
  );
}
