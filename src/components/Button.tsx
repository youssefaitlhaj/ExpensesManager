import type { ButtonHTMLAttributes } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'gold'
  size?: 'sm' | 'md'
}

const styles = {
  // `accent-deep` on hover rather than a lighter tint: darkening reads as
  // "pressed" and keeps white text well clear of the contrast floor.
  primary: 'bg-accent text-on-accent hover:bg-accent-deep shadow-card hover:shadow-card-hover',
  secondary: 'bg-surface text-ink border border-line-strong hover:bg-surface-2',
  danger: 'bg-bad text-white hover:bg-bad/90 shadow-card hover:shadow-card-hover',
  // Gold carries ink text, never white — white on this gold fails contrast.
  gold: 'bg-highlight text-ink hover:bg-highlight/80 shadow-card hover:shadow-card-hover',
}

const sizes = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2.5 text-sm',
}

export function Button({ variant = 'primary', size = 'md', className = '', ...props }: Props) {
  return (
    <button
      {...props}
      className={`rounded-lg font-medium transition duration-150 ease-out
                  active:scale-[0.97]
                  disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100
                  focus-visible:outline-none focus-visible:ring-2
                  focus-visible:ring-offset-2 focus-visible:ring-accent-ink
                  ${sizes[size]} ${styles[variant]} ${className}`}
    />
  )
}
