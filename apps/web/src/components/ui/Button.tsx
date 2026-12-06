import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { clsx } from 'clsx';
import Spinner from './Spinner';

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-text-inverse font-semibold hover:brightness-110 active:scale-[0.98] shadow-[0_0_20px_-4px_rgba(0,212,255,0.4)]',
  secondary:
    'bg-bg-elevated/80 border border-border-default text-text-primary hover:bg-bg-overlay hover:border-border-strong',
  danger:
    'bg-danger-dim/40 border border-danger/40 text-danger hover:bg-danger-dim',
  ghost:
    'bg-transparent text-text-secondary hover:text-text-primary hover:bg-bg-elevated',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'px-3 py-[6px] text-label',
  md: 'px-5 py-[10px] text-body',
  lg: 'px-6 py-3 text-body',
};

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      isLoading = false,
      leftIcon,
      rightIcon,
      children,
      className,
      disabled,
      ...props
    },
    ref,
  ) => {
    return (
      <button
        ref={ref}
        className={clsx(
          'inline-flex items-center justify-center gap-2 rounded-lg font-medium font-sans transition-all duration-150 cursor-pointer',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
          'disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
          variantStyles[variant],
          sizeStyles[size],
          className,
        )}
        disabled={disabled || isLoading}
        {...props}
      >
        {isLoading ? (
          <Spinner size="sm" />
        ) : (
          leftIcon
        )}
        {children}
        {!isLoading && rightIcon}
      </button>
    );
  },
);

Button.displayName = 'Button';

export default Button;
