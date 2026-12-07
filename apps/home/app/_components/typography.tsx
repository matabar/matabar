import Link from 'next/link';

/**
 * The shadcn Typography class strings (ui.shadcn.com/docs/components/typography),
 * verbatim: shadcn ships no heading or prose component.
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

export function Muted({children}: {children: React.ReactNode}) {
  return <p className="text-muted-foreground text-sm">{children}</p>;
}

export function List({children}: {children: React.ReactNode}) {
  return <ul className="my-6 ml-6 list-disc [&>li]:mt-2">{children}</ul>;
}

export function InlineCode({children}: {children: React.ReactNode}) {
  return (
    <code className="bg-muted relative rounded px-[0.3rem] py-[0.2rem] font-mono text-sm font-semibold">
      {children}
    </code>
  );
}

const linkClass = 'font-medium text-primary underline underline-offset-4';

/** An internal link in the Typography link style. */
export function TextLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={linkClass}>
      {children}
    </Link>
  );
}

/** An external link in the Typography link style. */
export function ExternalLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a href={href} className={linkClass}>
      {children}
    </a>
  );
}
