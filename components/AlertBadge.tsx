import React from 'react';

interface AlertBadgeProps {
  count: number;
  max?: number;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  title?: string;
}

export const AlertBadge: React.FC<AlertBadgeProps> = ({
  count,
  max = 99,
  size = 'sm',
  className = '',
  title,
}) => {
  if (!count || count <= 0) return null;

  const display = count > max ? `${max}+` : String(count);

  const sizeClasses =
    size === 'xs'
      ? 'min-w-[16px] h-4 px-1 text-[10px] leading-none'
      : size === 'md'
        ? 'min-w-[22px] h-[22px] px-1.5 text-xs leading-none'
        : 'min-w-[18px] h-[18px] px-1.5 text-[10px] leading-none';

  return (
    <span
      title={title}
      className={`inline-flex items-center justify-center bg-red-500 text-white font-bold rounded-full shadow-sm ${sizeClasses} ${className}`}
    >
      {display}
    </span>
  );
};
