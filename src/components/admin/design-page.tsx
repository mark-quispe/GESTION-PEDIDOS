import type { ReactNode } from "react";
import "./design-page.css";

/** Aplicar a toda la pestaña, incluida su cabecera. */
export function DesignPage({ title, description, actions, children }: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="design-page">
      <header className="design-page-header">
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="design-page-actions">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function DesignCard({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return <section className={`design-card ${className}`}>{title && <h2>{title}</h2>}{children}</section>;
}
