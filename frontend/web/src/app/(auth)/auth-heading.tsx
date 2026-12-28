/** Shared heading for the auth cards: display type, one plain sentence under it. */
export function AuthHeading({ title, sub }: { title: string; sub?: string }) {
  return (
    <div>
      <h1 className="font-display text-[30px] font-extrabold leading-tight tracking-tight text-primary">{title}</h1>
      {sub ? <p className="mt-1.5 text-[15px] text-muted-foreground-subtle">{sub}</p> : null}
    </div>
  );
}

/** "hoặc …" divider between the demo doors and the email form. */
export function OrDivider({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-[13px] font-semibold text-muted-foreground" role="separator" aria-label={String(children)}>
      <span className="h-px flex-1 bg-border" aria-hidden />
      <span aria-hidden>{children}</span>
      <span className="h-px flex-1 bg-border" aria-hidden />
    </div>
  );
}
