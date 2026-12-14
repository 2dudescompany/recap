export default function DashboardLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-2">
          <div className="h-7 w-48 rounded-lg bg-muted/80" />
          <div className="h-4 w-72 rounded-md bg-muted/60" />
        </div>
        <div className="h-9 w-32 rounded-lg bg-muted/70" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-32 rounded-2xl border border-white/50 dark:border-white/10 bg-card backdrop-blur-xl p-6 space-y-3"
          >
            <div className="h-4 w-24 rounded bg-muted/70" />
            <div className="h-8 w-14 rounded bg-muted/80" />
            <div className="h-3 w-28 rounded bg-muted/50" />
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {[1, 2].map((i) => (
          <div
            key={i}
            className="h-64 rounded-2xl border border-white/50 dark:border-white/10 bg-card backdrop-blur-xl p-6 space-y-4"
          >
            <div className="h-5 w-36 rounded bg-muted/75" />
            <div className="space-y-2.5">
              <div className="h-12 w-full rounded-xl bg-muted/60" />
              <div className="h-12 w-full rounded-xl bg-muted/50" />
              <div className="h-12 w-full rounded-xl bg-muted/40" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
