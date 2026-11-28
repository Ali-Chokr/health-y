/** Class names shared by components that render different elements (button, link, ...). */

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'
export type ButtonStyle = { variant?: ButtonVariant; size?: ButtonSize; block?: boolean; className?: string }

const buttonBase =
  'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60'

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-strong',
  secondary: 'bg-surface-2 text-ink-1 hover:bg-line',
  outline: 'border border-line bg-surface-1 text-ink-1 hover:bg-surface-2',
  ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink-1',
  danger: 'bg-error text-white hover:bg-red-700',
}

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2 text-sm',
  lg: 'px-5 py-3 text-base',
}

export function buttonClasses({ variant = 'primary', size = 'md', block = false, className = '' }: ButtonStyle = {}) {
  return [buttonBase, buttonVariants[variant], buttonSizes[size], block ? 'w-full' : '', className]
    .filter(Boolean)
    .join(' ')
}

export const controlClasses =
  'block w-full rounded-lg border border-line bg-surface-1 px-3 py-2 text-sm text-ink-1 placeholder:text-ink-3 focus:border-accent focus:outline-2 focus:outline-accent/30 aria-[invalid=true]:border-error'

export const linkClasses = 'font-medium text-accent-strong underline-offset-2 hover:underline'
