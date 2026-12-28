export function Splash() {
  return (
    <div className="grid h-dvh place-items-center" role="status" aria-label="Loading">
      <div className="h-0.5 w-32 overflow-hidden rounded-full bg-ink/10">
        <div className="sweep h-full w-1/3 rounded-full bg-gradient-to-r from-peach via-rose to-ice" />
      </div>
    </div>
  );
}
