import Link from "next/link"

export default function Page() {
  return (
    <div className="grid min-h-svh grid-rows-[1fr_auto] place-items-center px-4 py-6">
      <main>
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
      <footer className="flex gap-6 text-sm opacity-70">
        <Link href="/privacy" className="underline-offset-4 hover:underline">
          Privacy
        </Link>
        <Link href="/terms" className="underline-offset-4 hover:underline">
          Terms
        </Link>
      </footer>
    </div>
  )
}
