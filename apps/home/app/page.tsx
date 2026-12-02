export default function Page() {
  return (
    <main className="grid min-h-svh place-items-center px-4 py-6">
      <h1 className="text-[clamp(1.4rem,6.5vw,2.75rem)] font-bold tracking-[-0.02em] [overflow-wrap:anywhere]">
        <span className="text-primary" aria-hidden="true">
          ${" "}
        </span>
        matabar.online
        <span
          className="animate-blink ml-[0.15em] inline-block h-[1em] w-[0.55em] bg-primary align-[-0.12em]"
          aria-hidden="true"
        />
      </h1>
    </main>
  )
}
