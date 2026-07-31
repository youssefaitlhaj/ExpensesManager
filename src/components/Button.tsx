import type { ButtonHTMLAttributes } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'gold'
}

const styles = {
  // `accent-deep` on hover rather than a lighter tint: darkening reads as
  // "pressed" and keeps white text well clear of the contrast floor.
  primary: 'bg-accent text-white hover:bg-accent-deep shadow-card',
  secondary: 'bg-white text-ink border border-slate-300 hover:bg-slate-50',
  danger: 'bg-bad text-white hover:bg-red-700 shadow-card',
  // Gold carries ink text, never white — white on this gold is only 2.34:1.
  gold: 'bg-gold text-ink hover:bg-gold-bright shadow-card',
}

export function Button({ variant = 'primary', className = '', ...props }: Props) {
  return (
    <button
      {...props}
      className={`rounded-lg px-4 py-2.5 text-sm font-medium transition
                  disabled:opacity-50 disabled:cursor-not-allowed
                  focus-visible:outline-none focus-visible:ring-2
                  focus-visible:ring-offset-2 focus-visible:ring-accent
                  ${styles[variant]} ${className}`}
    />
  )
}
