import type { ReactNode } from 'react';

/** The bar at the bottom of a task: always the same place for the answer, the marking and the way on. */
export function Dock({ tone, title, actions, children }: { tone?: 'good' | 'bad' | 'warn'; title?: string; actions: ReactNode; children?: ReactNode }) {
  return (
    <div className={`dock ${tone ?? ''}`} role={tone ? 'status' : undefined}>
      {tone && (
        <div className="dock-said">
          {title && (
            <strong className="dock-title">
              <svg viewBox="0 0 24 24" aria-hidden="true" className="dock-mark">
                <circle cx={12} cy={12} r={12} />
                <path d={tone === 'good' ? 'M6.5 12.5l3.8 3.8 7.2-8' : tone === 'bad' ? 'M8 8l8 8M16 8l-8 8' : 'M12 6.5v6.5M12 17v.2'} />
              </svg>
              {title}
            </strong>
          )}
          {children}
        </div>
      )}
      <div className="dock-actions">{actions}</div>
    </div>
  );
}
