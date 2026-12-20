import Link from "./pending-link";
import type { ReactNode } from "react";
export function Action({
  href,
  children,
  secondary = false,
}: {
  href: string;
  children: ReactNode;
  secondary?: boolean;
}) {
  return (
    <Link className={`button${secondary ? " secondary" : ""}`} href={href}>
      {children}
    </Link>
  );
}
export function Badge({ children }: { children: ReactNode }) {
  return <span className="badge">{children}</span>;
}
export function PageHeading({
  eyebrow,
  title,
  info,
  children,
  className,
}: {
  eyebrow?: ReactNode;
  title: string;
  info?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={className ? `page-heading ${className}` : "page-heading"}
    >
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      {info ? (
        <div className="page-heading-title">
          <h1>{title}</h1>
          {info}
        </div>
      ) : (
        <h1>{title}</h1>
      )}
      {children && <p className="muted">{children}</p>}
    </header>
  );
}
export function EmptyState({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="empty-state">
      <span className="empty-mark" aria-hidden="true">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 10h18M9 15h6" />
        </svg>
      </span>
      <h2>{title}</h2>
      <p className="muted">{children}</p>
    </section>
  );
}
