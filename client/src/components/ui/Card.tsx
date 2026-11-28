import type { HTMLAttributes, ReactNode } from 'react'

type CardProps = HTMLAttributes<HTMLElement> & { as?: 'div' | 'section' | 'article' | 'li'; padded?: boolean }

export function Card({ as: Tag = 'div', padded = true, className = '', ...props }: CardProps) {
  return (
    <Tag
      className={`rounded-xl border border-line bg-surface-1 shadow-sm ${padded ? 'p-5' : ''} ${className}`}
      {...props}
    />
  )
}

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'error'

const badgeTones: Record<BadgeTone, string> = {
  neutral: 'bg-surface-2 text-ink-2',
  accent: 'bg-accent-soft text-accent-strong',
  success: 'bg-success-soft text-green-800',
  warning: 'bg-warning-soft text-warning',
  error: 'bg-error-soft text-red-800',
}

export function Badge({ tone = 'neutral', children, className = '' }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${badgeTones[tone]} ${className}`}>
      {children}
    </span>
  )
}

type AlertTone = 'info' | 'success' | 'warning' | 'error'

const alertTones: Record<AlertTone, string> = {
  info: 'border-accent/30 bg-accent-soft/60 text-ink-1',
  success: 'border-green-200 bg-success-soft text-green-900',
  warning: 'border-amber-200 bg-warning-soft text-amber-900',
  error: 'border-red-200 bg-error-soft text-red-900',
}

/** Errors are announced right away (role="alert"); other tones politely (role="status"). */
export function Alert({ tone = 'info', title, children, className = '' }: { tone?: AlertTone; title?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-lg border px-4 py-3 text-sm ${alertTones[tone]} ${className}`}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl space-y-2">
        <h1 className="font-display text-3xl tracking-tight text-ink-1 sm:text-4xl">{title}</h1>
        {description && <p className="text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function SectionTitle({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <h2 className={`font-display text-xl tracking-tight text-ink-1 ${className}`}>{children}</h2>
}

export function EmptyState({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-surface-1/60 px-6 py-10 text-center">
      <p className="font-medium text-ink-1">{title}</p>
      {children && <div className="mt-2 text-sm text-ink-2">{children}</div>}
    </div>
  )
}
