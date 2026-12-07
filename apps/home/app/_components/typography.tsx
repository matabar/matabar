import Link from 'next/link';

import {Button} from '@/components/ui/button';

/**
 * The shadcn Typography class strings (ui.shadcn.com/docs/components/typography),
 * verbatim, for what shadcn has no component for (headings, paragraphs, lists,
 * inline code); links use the stock `Button variant="link"`.
 */
export function H1({children}: {children: React.ReactNode}) {
  return (
    <h1 className="scroll-m-20 text-center text-4xl font-extrabold tracking-tight text-balance">
      {children}
    </h1>
  );
}

export function H2({children}: {children: React.ReactNode}) {
  return (
    <h2 className="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight first:mt-0">
      {children}
    </h2>
  );
}

export function P({children}: {children: React.ReactNode}) {
  return <p className="leading-7 [&:not(:first-child)]:mt-6">{children}</p>;
}

export function Lead({children}: {children: React.ReactNode}) {
  return <p className="text-xl text-muted-foreground">{children}</p>;
}

export function Muted({children}: {children: React.ReactNode}) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

export function List({children}: {children: React.ReactNode}) {
  return <ul className="my-6 ml-6 list-disc [&>li]:mt-2">{children}</ul>;
}

export function InlineCode({children}: {children: React.ReactNode}) {
  return (
    <code className="relative rounded bg-muted px-[0.3rem] py-[0.2rem] font-mono text-sm font-semibold">
      {children}
    </code>
  );
}

/** An internal link: the stock shadcn link button. */
export function TextLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Button variant="link" asChild className="p-0">
      <Link href={href}>{children}</Link>
    </Button>
  );
}

/** An external link: the stock shadcn link button. */
export function ExternalLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Button variant="link" asChild className="p-0">
      <a href={href}>{children}</a>
    </Button>
  );
}
