import Link from 'next/link';

const link =
  'inline-flex min-h-11 items-center text-primary underline underline-offset-4';

/**
 * The body of the 404 and error pages: a terminal prompt line, a heading, a
 * short explanation and the ways onward. `actions` comes first (for example
 * the "Try again" button).
 */
export function StatusPage({
  command,
  title,
  children,
  actions,
}: {
  command: string;
  title: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-4 py-10">
      <p className="mb-2 break-all font-mono text-sm opacity-70">$ {command}</p>
      <h1 className="mb-4 text-2xl font-bold">{title}</h1>
      <p className="mb-6 leading-relaxed">{children}</p>
      <nav
        aria-label="Ways back"
        className="flex flex-wrap items-center gap-x-6"
      >
        {actions}
        <Link href="/" className={link}>
          Home
        </Link>
        <Link href="/docs" className={link}>
          Docs
        </Link>
        <Link href="/login" className={link}>
          Sign in
        </Link>
      </nav>
    </main>
  );
}
