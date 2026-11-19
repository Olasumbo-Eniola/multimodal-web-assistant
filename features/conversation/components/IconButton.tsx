import {
  forwardRef,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from 'react';

interface IconButtonProps extends ComponentPropsWithoutRef<'button'> {
  children: ReactNode;
  label: string;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    {
      children,
      className = '',
      label,
      type = 'button',
      ...buttonProps
    },
    ref,
  ) {
    return (
      <button
        {...buttonProps}
        ref={ref}
        className={`icon-button ${className}`.trim()}
        type={type}
        aria-label={label}
        title={label}
      >
        {children}
      </button>
    );
  },
);
