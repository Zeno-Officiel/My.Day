import React from 'react';
import {
  Compass,
  Crown,
  Flame,
  Mountain,
  Shield,
  Sparkles,
  Star,
  User as UserIcon,
} from 'lucide-react';
import { AVATAR_IMAGE_MAP, FRAME_IMAGE_MAP, isSafeImageUrl } from '../lib/gamification';
import type { AvatarId, FrameId } from '../types/gamification';

interface AvatarWithFrameProps {
  displayName: string;
  photoURL?: string | null;
  avatarId?: AvatarId;
  frameId?: FrameId;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_MAP = {
  sm: { outer: 'h-8 w-8', ring: 'p-[2px]', icon: 'h-3.5 w-3.5', text: 'text-xs' },
  md: { outer: 'h-10 w-10', ring: 'p-[2px]', icon: 'h-4 w-4', text: 'text-sm' },
  lg: { outer: 'h-16 w-16', ring: 'p-[3px]', icon: 'h-7 w-7', text: 'text-xl' },
  xl: { outer: 'h-20 w-20', ring: 'p-[3px]', icon: 'h-9 w-9', text: 'text-2xl' },
};

const FRAME_STYLE: Record<FrameId, string> = {
  none: 'bg-white/10',
  crimson: 'bg-gradient-to-tr from-red-700 via-red-500 to-rose-400',
  shadow: 'bg-gradient-to-tr from-zinc-700 via-zinc-400 to-zinc-700',
  elite: 'bg-gradient-to-tr from-blue-700 via-sky-400 to-blue-600',
  master: 'bg-gradient-to-tr from-amber-700 via-amber-400 to-orange-500',
  legendary: 'bg-gradient-to-tr from-yellow-600 via-amber-300 to-red-500 shadow-[0_0_20px_rgba(234,179,8,0.35)]',
};

const FRAME_SCALE_MAP: Partial<Record<FrameId, string>> = {
  crimson: 'h-[132%] w-[132%]',
  elite: 'h-[128%] w-[128%]',
  shadow: 'h-[124%] w-[124%]',
  master: 'h-[128%] w-[128%]',
  legendary: 'h-[136%] w-[136%]',
};

function renderAvatarIcon(avatarId: AvatarId, className: string) {
  switch (avatarId) {
    case 'flame':
      return <Flame className={className} />;
    case 'mountain':
      return <Mountain className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'owl':
      return <Sparkles className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'star':
      return <Star className={className} />;
    case 'crown':
      return <Crown className={className} />;
    default:
      return <UserIcon className={className} />;
  }
}

export const AvatarWithFrame: React.FC<AvatarWithFrameProps> = ({
  displayName,
  photoURL,
  avatarId = 'monogram',
  frameId = 'none',
  size = 'md',
  className = '',
}) => {
  const s = SIZE_MAP[size];
  const initial = (displayName || 'M').trim().slice(0, 1).toUpperCase();
  const safePhoto = photoURL && isSafeImageUrl(photoURL) ? photoURL : null;
  const avatarArt = AVATAR_IMAGE_MAP[avatarId];
  const frameArt = FRAME_IMAGE_MAP[frameId];

  const innerContent = avatarArt ? (
    <img src={avatarArt} alt={displayName} className="h-full w-full object-cover" />
  ) : avatarId === 'monogram' && safePhoto ? (
    <img
      src={safePhoto}
      alt={displayName}
      referrerPolicy="no-referrer"
      className="h-full w-full object-cover"
    />
  ) : avatarId === 'monogram' ? (
    <span className={`font-semibold ${s.text}`} style={{ color: 'var(--md-accent, #dc2626)' }}>
      {initial}
    </span>
  ) : (
    <span style={{ color: 'var(--md-accent, #dc2626)' }}>
      {renderAvatarIcon(avatarId, s.icon)}
    </span>
  );

  if (frameArt) {
    const scaleClass = FRAME_SCALE_MAP[frameId] ?? 'h-[128%] w-[128%]';
    return (
      <div className={`relative inline-flex shrink-0 items-center justify-center ${s.outer} ${className}`}>
        <div className="flex h-[74%] w-[74%] items-center justify-center overflow-hidden rounded-full bg-[#18181f] text-zinc-100">
          {innerContent}
        </div>
        <img
          src={frameArt}
          alt=""
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-1/2 ${scaleClass} max-w-none -translate-x-1/2 -translate-y-1/2 object-contain select-none`}
        />
      </div>
    );
  }

  return (
    <div
      className={`relative shrink-0 rounded-full ${s.outer} ${s.ring} ${FRAME_STYLE[frameId] ?? FRAME_STYLE.none} ${className}`}
    >
      <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#18181f] text-zinc-100">
        {innerContent}
      </div>
    </div>
  );
};
