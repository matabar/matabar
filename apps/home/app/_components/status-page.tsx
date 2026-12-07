import Link from 'next/link';

import {Button} from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty';

/**
 * The body of the 404 and error pages: a heading, a short explanation and the
 * ways onward. `actions` comes first (for example the "Try again" button).
 */
export function StatusPage({
  title,
  children,
  actions,
}: {
  title: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <main id="main" className="flex min-h-svh flex-1">
      <Empty>
        <EmptyHeader>
          <EmptyTitle>
            <h1 className="scroll-m-20 text-4xl font-extrabold tracking-tight text-balance">
              {title}
            </h1>
          </EmptyTitle>
          <EmptyDescription>{children}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <nav aria-label="Ways back" className="flex flex-wrap gap-2">
            {actions}
            <Button asChild variant="outline">
              <Link href="/">Home</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/docs">Docs</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/login">Sign in</Link>
            </Button>
          </nav>
        </EmptyContent>
      </Empty>
    </main>
  );
}
