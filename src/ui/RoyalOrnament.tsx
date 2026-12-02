import React from 'react';

/**
 * Reusable AAA Supercell-Royal Ornament & Heraldry Library
 * Shared across Post-Match (Defeat / Victory / Boss Slain), Career Stats,
 * Store, Battle Pass, Quests, Armory, Lobby, and Legal / Account modals.
 */

export const RoyalLaurelWreath: React.FC<{
  side: 'left' | 'right';
  className?: string;
}> = ({ side, className = '' }) => (
  <svg
    viewBox="0 0 40 64"
    aria-hidden="true"
    className={`pointer-events-none select-none ${side === 'right' ? '-scale-x-100' : ''} ${className}`}
  >
    <g fill="currentColor">
      <path d="M28 57c-9-4-16-14-17-26C10 19 15 10 22 5c-4 8-7 16-6 26 1 11 6 19 12 26z" opacity="0.55" />
      <ellipse cx="14" cy="14" rx="5.5" ry="2.6" transform="rotate(-38 14 14)" />
      <ellipse cx="10" cy="24" rx="6" ry="2.7" transform="rotate(-18 10 24)" />
      <ellipse cx="9.5" cy="34.5" rx="6" ry="2.7" transform="rotate(6 9.5 34.5)" />
      <ellipse cx="12.5" cy="45" rx="5.8" ry="2.6" transform="rotate(28 12.5 45)" />
      <ellipse cx="18.5" cy="53.5" rx="5.2" ry="2.4" transform="rotate(46 18.5 53.5)" />
      <ellipse cx="20.5" cy="19.5" rx="4.6" ry="2.1" transform="rotate(24 20.5 19.5)" opacity="0.82" />
      <ellipse cx="17.5" cy="29.5" rx="4.8" ry="2.2" transform="rotate(40 17.5 29.5)" opacity="0.82" />
      <ellipse cx="18.5" cy="40" rx="4.6" ry="2.1" transform="rotate(56 18.5 40)" opacity="0.82" />
    </g>
  </svg>
);

export const RoyalSpearDivider: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div className={`flex items-center justify-center gap-3 ${className}`}>
    <span
      aria-hidden="true"
      className="hidden h-[2px] w-12 shrink-0 sm:block"
      style={{
        background: 'linear-gradient(90deg, transparent 0%, #f5c654 100%)',
        clipPath: 'polygon(0 50%, 100% 0, 100% 100%)',
      }}
    />
    <div className="text-center">{children}</div>
    <span
      aria-hidden="true"
      className="hidden h-[2px] w-12 shrink-0 sm:block"
      style={{
        background: 'linear-gradient(90deg, #f5c654 0%, transparent 100%)',
        clipPath: 'polygon(0 0, 100% 50%, 0 100%)',
      }}
    />
  </div>
);

export const RoyalGoldCoinIcon: React.FC<{ className?: string }> = ({
  className = 'h-6 w-6 shrink-0',
}) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="rcGoldOuter" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FFF7BD" />
        <stop offset="48%" stopColor="#F5BA32" />
        <stop offset="100%" stopColor="#B3660A" />
      </linearGradient>
      <linearGradient id="rcGoldInner" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#FFEA88" />
        <stop offset="100%" stopColor="#D98310" />
      </linearGradient>
    </defs>
    <circle cx="16" cy="16" r="14" fill="url(#rcGoldOuter)" stroke="#6E3C05" strokeWidth="1.6" />
    <circle cx="16" cy="16" r="10.4" fill="url(#rcGoldInner)" stroke="#FFF3B2" strokeWidth="1.1" />
    <path
      d="M16 9l2 4.1 4.5.62-3.28 3.16.8 4.48L16 19.22l-4.02 2.14.8-4.48L9.5 13.72l4.5-.62L16 9z"
      fill="#FFF9D6"
    />
  </svg>
);

export const RoyalCoinStackIcon: React.FC<{ className?: string }> = ({
  className = 'h-6 w-7 shrink-0',
}) => (
  <svg viewBox="0 0 38 30" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="rcStackSide" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#A95F08" />
        <stop offset="45%" stopColor="#FFD96A" />
        <stop offset="100%" stopColor="#8E4E06" />
      </linearGradient>
      <linearGradient id="rcStackTop" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FFF8C4" />
        <stop offset="100%" stopColor="#F0AE28" />
      </linearGradient>
    </defs>
    {/* Left tall coin pile */}
    <ellipse cx="14" cy="23" rx="9" ry="3.8" fill="url(#rcStackSide)" stroke="#643604" strokeWidth="1" />
    <ellipse cx="14" cy="19.5" rx="9" ry="3.8" fill="url(#rcStackSide)" stroke="#643604" strokeWidth="1" />
    <ellipse cx="14" cy="16" rx="9" ry="3.8" fill="url(#rcStackSide)" stroke="#643604" strokeWidth="1" />
    <ellipse cx="14" cy="12.5" rx="9" ry="3.8" fill="url(#rcStackSide)" stroke="#643604" strokeWidth="1" />
    <ellipse cx="14" cy="9.5" rx="9" ry="3.8" fill="url(#rcStackTop)" stroke="#754106" strokeWidth="1" />
    {/* Right shorter pile */}
    <ellipse cx="26" cy="24.5" rx="8" ry="3.4" fill="url(#rcStackSide)" stroke="#643604" strokeWidth="1" />
    <ellipse cx="26" cy="21" rx="8" ry="3.4" fill="url(#rcStackSide)" stroke="#643604" strokeWidth="1" />
    <ellipse cx="26" cy="17.8" rx="8" ry="3.4" fill="url(#rcStackTop)" stroke="#754106" strokeWidth="1" />
  </svg>
);

export const RoyalXpShieldCrest: React.FC<{ className?: string }> = ({
  className = 'h-12 w-12 shrink-0',
}) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="xpGoldRim" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FFF6BC" />
        <stop offset="50%" stopColor="#F2B93B" />
        <stop offset="100%" stopColor="#9E5E0B" />
      </linearGradient>
      <linearGradient id="xpBlueCore" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#58D2FF" />
        <stop offset="48%" stopColor="#1B7BE6" />
        <stop offset="100%" stopColor="#0A3B8F" />
      </linearGradient>
    </defs>
    {/* Subtle blue laurel wings */}
    <g fill="#42b3ff" opacity="0.6">
      <path d="M16 48C8 43 4 33 6 22c2 7 6 14 11 19l-1 7z" />
      <path d="M48 48c8-5 12-15 10-26-2 7-6 14-11 19l1 7z" />
      <ellipse cx="10" cy="29" rx="4.5" ry="2" transform="rotate(-24 10 29)" />
      <ellipse cx="12" cy="39" rx="4.5" ry="2" transform="rotate(14 12 39)" />
      <ellipse cx="54" cy="29" rx="4.5" ry="2" transform="rotate(24 54 29)" />
      <ellipse cx="52" cy="39" rx="4.5" ry="2" transform="rotate(-14 52 39)" />
    </g>
    {/* Shield */}
    <path
      d="M32 7 L50 13.5 V31 C50 43.5 41.5 52 32 57 C22.5 52 14 43.5 14 31 V13.5 Z"
      fill="url(#xpGoldRim)"
      stroke="#5E3505"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path
      d="M32 11.5 L45.5 16.5 V30.5 C45.5 40.5 39 47.6 32 51.8 C25 47.6 18.5 40.5 18.5 30.5 V16.5 Z"
      fill="url(#xpBlueCore)"
    />
    {/* Top specular shine */}
    <path
      d="M32 12 L44.5 16.8 V25 C39 22 25 22 19.5 25 V16.8 Z"
      fill="#ffffff"
      opacity="0.24"
    />
    {/* Glowing White Star */}
    <path
      d="M32 19.5l3.2 6.7 7.4 1.05-5.35 5.18 1.28 7.35L32 36.25l-6.53 3.53 1.28-7.35-5.35-5.18 7.4-1.05L32 19.5z"
      fill="#ffffff"
      stroke="#0e4da4"
      strokeWidth="0.9"
    />
  </svg>
);

export const RoyalTreasureChestGraphic: React.FC<{
  imageUrl?: string | null;
  className?: string;
}> = ({ imageUrl, className = 'h-16 w-20 shrink-0' }) => {
  if (imageUrl) {
    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-xl opacity-80 blur-md"
          style={{
            background:
              'radial-gradient(circle, rgba(255,214,88,0.62) 0%, rgba(245,158,11,0.18) 55%, transparent 78%)',
          }}
        />
        <img
          src={imageUrl}
          alt="Gold Treasure Chest"
          className="relative z-10 h-full w-full rounded-xl object-cover drop-shadow-[0_4px_12px_rgba(255,198,64,0.55)]"
          style={{
            maskImage: 'radial-gradient(ellipse 84% 84% at 50% 50%, #000 66%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 84% 84% at 50% 50%, #000 66%, transparent 100%)',
          }}
        />
      </div>
    );
  }

  return (
    <svg viewBox="0 0 96 76" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="chestGlow" cx="50%" cy="42%" r="50%">
          <stop offset="0%" stopColor="#FFF4A3" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#F5AE28" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#F5AE28" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="chestWood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8E4E1E" />
          <stop offset="100%" stopColor="#4A240B" />
        </linearGradient>
        <linearGradient id="chestGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFF6BC" />
          <stop offset="48%" stopColor="#F0B12B" />
          <stop offset="100%" stopColor="#945509" />
        </linearGradient>
      </defs>
      <circle cx="48" cy="34" r="36" fill="url(#chestGlow)" />
      {/* Open Lid */}
      <path
        d="M16 32 C16 14 28 8 48 8 C68 8 80 14 80 32 Z"
        fill="url(#chestWood)"
        stroke="url(#chestGold)"
        strokeWidth="4"
      />
      {/* Overflowing Gold Coin Mound */}
      <ellipse cx="48" cy="35" rx="28" ry="11" fill="#F2AA1D" />
      <circle cx="33" cy="33" r="5" fill="#FFE87C" stroke="#A66008" strokeWidth="1" />
      <circle cx="42" cy="29" r="5.5" fill="#FFF3A8" stroke="#A66008" strokeWidth="1" />
      <circle cx="52" cy="29" r="5.5" fill="#FFE675" stroke="#A66008" strokeWidth="1" />
      <circle cx="62" cy="33" r="5" fill="#FFD957" stroke="#A66008" strokeWidth="1" />
      <circle cx="47" cy="34" r="5.2" fill="#FFF7BD" stroke="#A66008" strokeWidth="1" />
      {/* Chest Base */}
      <rect
        x="15"
        y="36"
        width="66"
        height="30"
        rx="5"
        fill="url(#chestWood)"
        stroke="url(#chestGold)"
        strokeWidth="4"
      />
      <rect x="27" y="36" width="6" height="30" fill="url(#chestGold)" />
      <rect x="63" y="36" width="6" height="30" fill="url(#chestGold)" />
      <rect
        x="42"
        y="40"
        width="12"
        height="14"
        rx="2.5"
        fill="url(#chestGold)"
        stroke="#5E3305"
        strokeWidth="1.4"
      />
      <circle cx="48" cy="46.5" r="2.2" fill="#3B1E05" />
      {/* Spilled coins at foot */}
      <ellipse cx="14" cy="67" rx="5.5" ry="2.6" fill="#FFE578" stroke="#8C4F06" strokeWidth="1" />
      <ellipse cx="22" cy="69" rx="5.5" ry="2.6" fill="#FFD552" stroke="#8C4F06" strokeWidth="1" />
      <ellipse cx="80" cy="68" rx="5.5" ry="2.6" fill="#FFE578" stroke="#8C4F06" strokeWidth="1" />
    </svg>
  );
};

export interface RoyalBannerCrestProps {
  variant: 'defeat' | 'victory' | 'boss' | 'draw';
  title: string;
}

/**
 * 3D Sculpted Castle Battlement + Gold Crown Shield + Unfurled Velvet Ribbon Crest
 * Overlaps the top forged-gold rim of the Post-Match plaque (matching reference craft!)
 */
export const RoyalBannerCrest: React.FC<RoyalBannerCrestProps> = ({ variant, title }) => {
  const isDefeat = variant === 'defeat';
  const isBoss = variant === 'boss';
  const isVictory = variant === 'victory' || isBoss;

  const ribbonGrad = isDefeat
    ? ['#cf2920', '#96120f', '#5d090a']
    : isBoss
      ? ['#d48814', '#9e5308', '#5e2b04']
      : isVictory
        ? ['#1d8df2', '#0d4fa8', '#082c68']
        : ['#4a5e7a', '#2c3d55', '#1a2638'];

  const shieldCore = isDefeat
    ? ['#d63522', '#87140d']
    : isVictory
      ? ['#ffe478', '#c97b0c']
      : ['#6982a3', '#354863'];

  const isShortTitle = title.length <= 8;

  return (
    <div className="royal-crest-banner-wrap" aria-hidden="false">
      <svg
        viewBox="0 0 460 152"
        className="pointer-events-none mx-auto block h-auto w-full max-w-[400px] drop-shadow-[0_10px_18px_rgba(3,9,22,0.86)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`crestGold-${variant}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFF7BE" />
            <stop offset="45%" stopColor="#F3BC40" />
            <stop offset="100%" stopColor="#94560A" />
          </linearGradient>
          <linearGradient id={`crestStone-${variant}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#94A1B8" />
            <stop offset="55%" stopColor="#58647A" />
            <stop offset="100%" stopColor="#2F394B" />
          </linearGradient>
          <linearGradient id={`crestRibbon-${variant}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={ribbonGrad[0]} />
            <stop offset="55%" stopColor={ribbonGrad[1]} />
            <stop offset="100%" stopColor={ribbonGrad[2]} />
          </linearGradient>
          <linearGradient id={`crestShield-${variant}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={shieldCore[0]} />
            <stop offset="100%" stopColor={shieldCore[1]} />
          </linearGradient>
          <radialGradient id={`crestHalo-${variant}`} cx="50%" cy="46%" r="48%">
            <stop
              offset="0%"
              stopColor={isDefeat ? '#ff6438' : isVictory ? '#ffe578' : '#7ac8ff'}
              stopOpacity="0.45"
            />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Ambient Halo */}
        <ellipse cx="230" cy="68" rx="195" ry="54" fill={`url(#crestHalo-${variant})`} />

        {/* Crossed Battle Arrows (Defeat) OR Golden Victory Wing Rays (Victory / Boss) */}
        {isDefeat ? (
          <g stroke="#5E3112" strokeWidth="1.5">
            <line x1="62" y1="36" x2="130" y2="94" stroke="#B07139" strokeWidth="5.5" strokeLinecap="round" />
            <polygon points="52,28 74,32 62,46" fill="#D42A1E" />
            <polygon points="64,38 80,42 70,52" fill="#ED4630" />
            <line x1="398" y1="36" x2="330" y2="94" stroke="#B07139" strokeWidth="5.5" strokeLinecap="round" />
            <polygon points="408,28 386,32 398,46" fill="#D42A1E" />
            <polygon points="396,38 380,42 390,52" fill="#ED4630" />
          </g>
        ) : (
          <g fill={`url(#crestGold-${variant})`} opacity="0.92">
            <polygon points="40,78 122,60 114,82 54,94" />
            <polygon points="420,78 338,60 346,82 406,94" />
            <polygon points="78,48 142,54 132,70 88,64" opacity="0.82" />
            <polygon points="382,48 318,54 328,70 372,64" opacity="0.82" />
          </g>
        )}

        {/* Stone Castle Battlement Silhouette Behind Ribbon */}
        <path
          d="M124 76 L134 38 H156 V48 H174 V34 H198 V46 H262 V34 H286 V48 H304 V38 H326 L336 76 Z"
          fill={`url(#crestStone-${variant})`}
          stroke="#222B3B"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path d="M136 52 H324" stroke="#B5C2D8" strokeWidth="1.5" opacity="0.35" />

        {/* Banner Side Tails */}
        <path
          d="M28 78 L88 64 L98 126 L52 138 L60 116 L34 122 Z"
          fill={ribbonGrad[2]}
          stroke="#3A0B0B"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M432 78 L372 64 L362 126 L408 138 L400 116 L426 122 Z"
          fill={ribbonGrad[2]}
          stroke="#3A0B0B"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Wide Unfurled Velvet Banner (Tattered Lower Edge on Defeat, Gold-Trimmed on Victory) */}
        {isDefeat ? (
          <path
            d="M66 60 Q230 46 394 60 L382 134 L352 124 L330 140 L298 128 L266 138 L230 128 L194 138 L162 128 L130 140 L108 124 L78 134 Z"
            fill={`url(#crestRibbon-${variant})`}
            stroke="#4E090B"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
        ) : (
          <path
            d="M54 58 Q230 46 406 58 L394 132 Q230 146 66 132 Z"
            fill={`url(#crestRibbon-${variant})`}
            stroke={`url(#crestGold-${variant})`}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
        )}

        {/* Top Velvet Fabric Specular Fold */}
        <path
          d="M72 65 Q230 53 388 65 L384 82 Q230 72 76 82 Z"
          fill="#ffffff"
          opacity="0.16"
        />

        {/* Golden Top Crown + Heraldic Shield (Cleanly Seated Above the Headline Text!) */}
        <path
          d="M206 24 L214 7 L225 17 L230 3 L235 17 L246 7 L254 24 Z"
          fill={`url(#crestGold-${variant})`}
          stroke="#6A3C06"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M230 18 L254 25 V43 C254 54 243 61 230 66 C217 61 206 54 206 43 V25 Z"
          fill={`url(#crestGold-${variant})`}
          stroke="#633805"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M230 23 L248 28.5 V42 C248 50 240 56 230 60 C220 56 212 50 212 42 V28.5 Z"
          fill={`url(#crestShield-${variant})`}
        />

        {/* Shield Emblem Icon */}
        {isDefeat ? (
          <g fill="#FFF7CC">
            <rect x="227.2" y="29.5" width="5.6" height="15.5" rx="2.5" />
            <circle cx="230" cy="51.2" r="3.1" />
          </g>
        ) : isVictory ? (
          <path
            d="M230 29l3.1 6.4 7.1 1-5.15 5 1.22 7.1L230 45.1l-6.27 3.4 1.22-7.1-5.15-5 7.1-1L230 29z"
            fill="#FFFDF0"
            stroke="#874F05"
            strokeWidth="1"
          />
        ) : (
          <g stroke="#FFF5C2" strokeWidth="3.2" strokeLinecap="round">
            <line x1="221" y1="33" x2="239" y2="51" />
            <line x1="239" y1="33" x2="221" y2="51" />
          </g>
        )}
      </svg>

      {/* Crisp Embossed Cinzel Headline Centered Cleanly on the Velvet Ribbon Below the Shield */}
      <h1
        data-testid="postmatch-headline"
        className={`royal-crest-title ${
          isDefeat ? 'is-defeat' : isVictory ? 'is-victory' : 'is-draw'
        } ${isShortTitle ? 'is-short' : 'is-long'}`}
      >
        {title}
      </h1>
    </div>
  );
};

export const RoyalBottomRelics: React.FC<{ variant: 'defeat' | 'victory' | 'boss' | 'draw' }> = ({
  variant,
}) => (
  <div className="pointer-events-none absolute -bottom-3 inset-x-0 z-20 flex items-end justify-between px-1 sm:px-3" aria-hidden="true">
    {/* Left Royal Shield Emblem */}
    <svg viewBox="0 0 72 68" className="h-12 w-12 drop-shadow-[0_6px_10px_rgba(0,0,0,0.85)] sm:h-14 sm:w-14">
      <defs>
        <linearGradient id="botShieldRim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFF5B8" />
          <stop offset="50%" stopColor="#E6A529" />
          <stop offset="100%" stopColor="#854D07" />
        </linearGradient>
        <linearGradient id="botShieldFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={variant === 'defeat' ? '#254275' : '#1E7CE0'} />
          <stop offset="100%" stopColor="#091834" />
        </linearGradient>
      </defs>
      <g transform="rotate(-14 36 36)">
        <path
          d="M36 6 L60 15 V36 C60 50 49 59 36 64 C23 59 12 50 12 36 V15 Z"
          fill="url(#botShieldRim)"
          stroke="#4F2C04"
          strokeWidth="2.2"
        />
        <path
          d="M36 12 L54 19 V35 C54 46 45.5 53 36 57.5 C26.5 53 18 46 18 35 V19 Z"
          fill="url(#botShieldFill)"
        />
        <path
          d="M25 38 L28 26 L33 32 L36 24 L39 32 L44 26 L47 38 Z"
          fill="url(#botShieldRim)"
        />
      </g>
    </svg>

    {/* Right Royal Broadsword */}
    <svg viewBox="0 0 80 68" className="h-12 w-14 drop-shadow-[0_6px_10px_rgba(0,0,0,0.85)] sm:h-14 sm:w-16">
      <defs>
        <linearGradient id="botBlade" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F5FAFF" />
          <stop offset="52%" stopColor="#9FB3CC" />
          <stop offset="100%" stopColor="#53657E" />
        </linearGradient>
        <linearGradient id="botHilt" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFF4B5" />
          <stop offset="100%" stopColor="#B87010" />
        </linearGradient>
      </defs>
      <polygon points="10,60 44,20 52,27 19,63" fill="url(#botBlade)" stroke="#243042" strokeWidth="1.8" />
      <line x1="14" y1="59" x2="47" y2="23" stroke="#ffffff" strokeWidth="1.4" opacity="0.65" />
      <rect x="42" y="12" width="6" height="24" rx="2.5" transform="rotate(-42 45 24)" fill="url(#botHilt)" stroke="#5E3505" strokeWidth="1.4" />
      <line x1="51" y1="19" x2="65" y2="7" stroke="#5E3211" strokeWidth="5.5" strokeLinecap="round" />
      <circle cx="67" cy="6" r="4.5" fill="url(#botHilt)" stroke="#5E3505" strokeWidth="1.4" />
    </svg>
  </div>
);
