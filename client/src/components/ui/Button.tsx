import type { ButtonHTMLAttributes, ComponentProps } from 'react'
import { Link } from 'react-router'
import { buttonClasses, type ButtonStyle } from './styles'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & ButtonStyle

export function Button({ variant, size, block, className, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={buttonClasses({ variant, size, block, className })} {...props} />
}

type ButtonLinkProps = ComponentProps<typeof Link> & ButtonStyle

/** A link that looks like a button. */
export function ButtonLink({ variant, size, block, className, ...props }: ButtonLinkProps) {
  return <Link className={buttonClasses({ variant, size, block, className })} {...props} />
}
