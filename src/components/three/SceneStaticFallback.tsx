export function SceneStaticFallback() {
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#070B14]"
      aria-hidden="true"
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_55%_45%,rgba(255,255,255,0.11),transparent_44%)]" />
      <div className="absolute left-[18%] top-[20%] h-56 w-56 rounded-full border border-white/[0.08]" />
      <div className="absolute right-[16%] top-[28%] h-72 w-72 rounded-full border border-white/[0.06]" />
    </div>
  );
}
