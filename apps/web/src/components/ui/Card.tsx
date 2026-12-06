import { type HTMLAttributes, type ReactNode } from 'react';
import { clsx } from 'clsx';

type CardVariant = 'base' | 'interactive' | 'accent';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  children: ReactNode;
}

const variantStyles: Record<CardVariant, string> = {
  base: 'ps-card',
  interactive:
    'ps-card ps-card-interactive cursor-pointer',
  accent:
    'ps-card border-l-2 border-l-accent',
};

export default function Card({
  variant = 'base',
  children,
  className,
  ...props
}: CardProps) {
  return (
    <div
      className={clsx(
        'rounded-xl p-6',
        variantStyles[variant],
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
