import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { useI18n } from '@/i18n/context'
import { controlClasses } from './styles'

type FieldProps = {
  label: ReactNode
  htmlFor: string
  hint?: ReactNode
  error?: string | null
  optional?: boolean
  className?: string
  children: ReactNode
}

/** Label + control + hint/error, with the ids wired for screen readers. */
export function Field({ label, htmlFor, hint, error, optional, className = '', children }: FieldProps) {
  const { t } = useI18n()
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink-1">
        {label}
        {optional && <span className="ml-1 font-normal text-ink-3">({t('common.optional')})</span>}
      </label>
      {children}
      {hint && !error && (
        <p id={`${htmlFor}-hint`} className="text-xs text-ink-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${htmlFor}-error`} className="text-xs font-medium text-error">
          {error}
        </p>
      )}
    </div>
  )
}

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${controlClasses} ${className}`} {...props} />
}

export function Select({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${controlClasses} ${className}`} {...props} />
}

export function Textarea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${controlClasses} ${className}`} {...props} />
}

export function Checkbox({ label, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    <label className={`inline-flex items-center gap-2 text-sm text-ink-1 ${className}`}>
      <input type="checkbox" className="h-4 w-4 rounded border-line accent-accent" {...props} />
      {label}
    </label>
  )
}
