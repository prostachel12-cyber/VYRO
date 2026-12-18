import { useState } from 'react';

interface AvatarProps {
  photoUrl?: string;
  firstName?: string;
  lastName?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function Avatar({ photoUrl, firstName = '', lastName = '', size = 'md' }: AvatarProps) {
  const [imgError, setImgError] = useState(false);

  const initials = `${firstName.charAt(0)}${lastName.charAt(0)}`.trim().toUpperCase() || 'V';
  const sizeClass =
    size === 'lg'
      ? 'w-20 h-20 text-xl'
      : size === 'sm'
        ? 'w-9 h-9 text-xs'
        : 'w-11 h-11 text-sm';

  if (photoUrl && !imgError) {
    return (
      <img
        src={photoUrl}
        alt={`${firstName} ${lastName}`.trim() || 'Player avatar'}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClass} rounded-full object-cover border border-neutral-800 bg-neutral-900 grayscale shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full border border-neutral-700 bg-neutral-900 text-neutral-200 font-semibold flex items-center justify-center shrink-0 select-none`}
      aria-label={`${firstName} ${lastName}`.trim() || 'Player avatar'}
    >
      {initials}
    </div>
  );
}
