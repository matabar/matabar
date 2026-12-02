import type { User } from "@workspace/auth"
import Link from "next/link"

const link = "text-primary underline-offset-4 hover:underline"

/** The landing page; `user` is the signed-in visitor or null. */
export function Landing({ user, deleted = false }: { user: User | null; deleted?: boolean }) {
  return (
    <div className="grid min-h-svh grid-rows-[auto_1fr_auto] place-items-center px-4 py-6">
      <nav aria-label="Account" className="flex gap-6 justify-self-end text-sm">
        {user ? (
          <>
            <span>
              Signed in as <strong>{user.name ?? user.email ?? "you"}</strong>
            </span>
            <Link href="/account" className={link}>
              Account
            </Link>
          </>
        ) : (
          <>
            <Link href="/login" className={link}>
              Register
            </Link>
            <Link href="/login" className={link}>
              Log in
            </Link>
          </>
        )}
      </nav>
      <main className="text-center">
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
        {deleted && !user ? (
          <p role="status" className="mt-4 text-sm">
            Your account has been deleted.
          </p>
        ) : null}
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
