import type { ReactNode } from "react";

type Props = {
  title: string;
  children: ReactNode;
  status?: ReactNode[];
};

// XP-style window. The title-bar buttons are decoration only.
export function Window({ title, children, status }: Props) {
  return (
    <section className="window" aria-label={title}>
      <div className="title-bar">
        <div className="title-bar-text">{title}</div>
        <div className="title-bar-controls" aria-hidden="true">
          <button aria-label="Minimize" tabIndex={-1} />
          <button aria-label="Maximize" tabIndex={-1} />
          <button aria-label="Close" tabIndex={-1} />
        </div>
      </div>
      <div className="window-body">{children}</div>
      {status && status.length > 0 && (
        <div className="status-bar">
          {status.map((field, i) => (
            <p className="status-bar-field" key={i}>
              {field}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
