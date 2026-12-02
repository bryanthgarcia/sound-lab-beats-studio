import React, { useState, useEffect, useRef, useId } from 'react';
import type {
  CommercialPrivileges,
  MusicProduct,
  SellerPlanTier,
  UserAccount,
  VendorProfile,
} from '../types';

export type BadgeType = 'owner' | 'ruby' | 'collaborator' | 'enterprise' | 'pro' | 'basic' | null;

interface ArtistBadgeProps {
  vendor?:
    | VendorProfile
    | MusicProduct
    | {
        isOwnerAccount?: boolean;
        isOwnerProduct?: boolean;
        planTier?: string;
        producerPlanTier?: string;
        manualBadgeTier?: string | null;
        producerManualBadgeTier?: string | null;
        commercialPrivileges?: CommercialPrivileges;
        producerName?: string;
        role?: string;
      }
    | null;
  user?:
    | UserAccount
    | {
        role?: string;
        artistAlias?: string;
        name?: string;
        planTier?: string;
        manualBadgeTier?: string | null;
        commercialPrivileges?: CommercialPrivileges;
      }
    | null;
  role?: string;
  planTier?: SellerPlanTier | string;
  isOwnerAccount?: boolean;
  producerName?: string;
  artistAlias?: string;
  manualBadgeTier?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  className?: string;
}

export function resolveBadgeType(params: {
  vendor?: ArtistBadgeProps['vendor'];
  user?: ArtistBadgeProps['user'];
  role?: string;
  planTier?: string;
  isOwnerAccount?: boolean;
  producerName?: string;
  artistAlias?: string;
  manualBadgeTier?: string | null;
}): BadgeType {
  // 0. Server-authoritative Owner identity always preserves Owner badge unless explicitly unchanged
  const isRealOwner =
    Boolean(params.isOwnerAccount) ||
    params.role === 'OWNER' ||
    params.user?.role === 'OWNER' ||
    Boolean(params.vendor && 'isOwnerAccount' in params.vendor && params.vendor.isOwnerAccount) ||
    Boolean(params.vendor && 'isOwnerProduct' in params.vendor && params.vendor.isOwnerProduct);

  if (isRealOwner) {
    return 'owner';
  }

  // 1. Check Manual Badge Tier override assigned exclusively by Owner (takes precedence over subscription)
  const manual = (
    params.manualBadgeTier ??
    (params.user && 'manualBadgeTier' in params.user ? params.user.manualBadgeTier : undefined) ??
    (params.vendor && 'manualBadgeTier' in params.vendor ? params.vendor.manualBadgeTier : undefined) ??
    (params.vendor && 'producerManualBadgeTier' in params.vendor
      ? params.vendor.producerManualBadgeTier
      : undefined)
  )?.toLowerCase();

  if (manual === 'none') return null;
  if (manual === 'owner') return 'owner';
  if (manual === 'ruby') return 'ruby';
  if (manual === 'collaborator') return 'collaborator';
  if (manual === 'enterprise') return 'enterprise';
  if (manual === 'pro') return 'pro';
  if (manual === 'basic') return 'basic';

  if (
    (params.user &&
      'commercialPrivileges' in params.user &&
      params.user.commercialPrivileges?.isRubyBadge) ||
    (params.vendor &&
      'commercialPrivileges' in params.vendor &&
      params.vendor.commercialPrivileges?.isRubyBadge)
  ) {
    return 'ruby';
  }

  if (
    (params.user &&
      'commercialPrivileges' in params.user &&
      params.user.commercialPrivileges?.isOfficialCollaborator) ||
    (params.vendor &&
      'commercialPrivileges' in params.vendor &&
      params.vendor.commercialPrivileges?.isOfficialCollaborator)
  ) {
    return 'collaborator';
  }

  // 2. Automatic Plan tier verification
  const tier = (
    params.planTier ||
    (params.user && 'planTier' in params.user ? params.user.planTier : undefined) ||
    (params.vendor && 'planTier' in params.vendor ? params.vendor.planTier : undefined) ||
    (params.vendor && 'producerPlanTier' in params.vendor
      ? params.vendor.producerPlanTier
      : undefined)
  )?.toUpperCase();

  if (tier === 'ENTERPRISE') return 'enterprise'; // Gold Seal
  if (tier === 'PRO') return 'pro';             // Silver Seal
  if (tier === 'BASIC') return 'basic';         // Bronze Seal
  if (tier === 'FREE' || !tier) return null;    // Free -> No badge

  return null;
}

/**
 * Generates a stylized scalloped circular verification seal SVG path with N lobes.
 * Creates unique silhouettes per tier while staying inspired by premier platform seals.
 */
function buildScallopedSealPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  lobes: number
): string {
  const step = (Math.PI * 2) / lobes;
  const parts: string[] = [];
  for (let i = 0; i < lobes; i++) {
    const a0 = i * step - Math.PI / 2;
    const aMid = a0 + step / 2;
    const a1 = a0 + step;

    const x0 = cx + innerR * Math.cos(a0);
    const y0 = cy + innerR * Math.sin(a0);
    const xCtrl = cx + outerR * Math.cos(aMid);
    const yCtrl = cy + outerR * Math.sin(aMid);
    const x1 = cx + innerR * Math.cos(a1);
    const y1 = cy + innerR * Math.sin(a1);

    if (i === 0) {
      parts.push(`M ${x0.toFixed(2)} ${y0.toFixed(2)}`);
    }
    parts.push(`Q ${xCtrl.toFixed(2)} ${yCtrl.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

const SEAL_PATHS = {
  // Bronze: 10 soft warm classic waves
  basic: buildScallopedSealPath(12, 12, 11.2, 9.15, 10),
  // Silver: 12 crisp precision petals
  pro: buildScallopedSealPath(12, 12, 11.4, 9.0, 12),
  // Gold: 14 royal sculpted points
  enterprise: buildScallopedSealPath(12, 12, 11.6, 8.95, 14),
  // Emerald Collaborator: 15 luminous scalloped waves
  collaborator: buildScallopedSealPath(12, 12, 11.7, 9.0, 15),
  // Ruby Administrator: 16 regal gemstone petals
  ruby: buildScallopedSealPath(12, 12, 11.7, 8.9, 16),
  // Owner: 16 fine crystalline crown scallops (rounded seal, NOT diamond shape)
  owner: buildScallopedSealPath(12, 12, 11.8, 9.1, 16),
};

export const ArtistBadge: React.FC<ArtistBadgeProps> = ({
  vendor,
  user,
  role,
  planTier,
  isOwnerAccount,
  producerName,
  artistAlias,
  manualBadgeTier,
  size = 'sm',
  showLabel = false,
  className = '',
}) => {
  const [showTooltip, setShowTooltip] = useState(false);
  const containerRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<number | null>(null);
  const uid = useId().replace(/:/g, '');

  const badgeType = resolveBadgeType({
    vendor,
    user,
    role,
    planTier,
    isOwnerAccount,
    producerName,
    artistAlias,
    manualBadgeTier,
  });

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setShowTooltip(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!badgeType) return null;

  const handleTap = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    setShowTooltip((prev) => !prev);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setShowTooltip(false);
    }, 3200);
  };

  const dimension =
    size === 'lg'
      ? 'w-5 h-5'
      : size === 'md'
      ? 'w-4 h-4'
      : size === 'xs'
      ? 'w-3.5 h-3.5'
      : 'w-4 h-4';

  const gradId = `slb-grad-${badgeType}-${uid}`;
  const innerGradId = `slb-inner-${badgeType}-${uid}`;
  const clipId = `slb-clip-${badgeType}-${uid}`;
  const sheenGradId = `slb-sheen-${badgeType}-${uid}`;

  const getBadgeConfig = () => {
    switch (badgeType) {
      case 'owner':
        return {
          title: 'Verificación Exclusiva – Propietario Oficial de Sound Lab Beats',
          shortLabel: 'Exclusiva Owner',
          sealPath: SEAL_PATHS.owner,
          wrapperAnim: 'slb-badge-diamond',
          shimmerAnim: 'slb-shimmer-diamond',
          borderStroke: '#E0F2FE',
          borderWidth: '0.85',
          innerRingRadius: 7.45,
          innerRingStroke: 'rgba(255,255,255,0.6)',
          checkStroke: '#FFFFFF',
          checkShadow: 'rgba(3, 105, 161, 0.85)',
          stops: (
            <>
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="22%" stopColor="#BAE6FD" />
              <stop offset="48%" stopColor="#38BDF8" />
              <stop offset="76%" stopColor="#818CF8" />
              <stop offset="100%" stopColor="#0284C7" />
            </>
          ),
          innerStops: (
            <>
              <stop offset="0%" stopColor="rgba(255,255,255,0.55)" />
              <stop offset="50%" stopColor="rgba(186,230,253,0.18)" />
              <stop offset="100%" stopColor="rgba(129,140,248,0.35)" />
            </>
          ),
          textClass: 'text-[#7DD3FC]',
          tooltipBorder: 'border-[#38BDF8]/60 bg-[#081628]/95 text-[#E0F2FE]',
          showSparkles: 2 as const,
        };
      case 'ruby':
        return {
          title: 'Verificación RUBÍ · Categoría Especial (Básico + Pro + Enterprise · 0% Comisión)',
          shortLabel: 'RUBÍ',
          sealPath: SEAL_PATHS.ruby,
          wrapperAnim: 'slb-badge-ruby',
          shimmerAnim: 'slb-shimmer-ruby',
          borderStroke: '#FECDD3',
          borderWidth: '0.85',
          innerRingRadius: 7.45,
          innerRingStroke: 'rgba(255,228,230,0.6)',
          checkStroke: '#FFFFFF',
          checkShadow: 'rgba(136, 19, 55, 0.85)',
          stops: (
            <>
              <stop offset="0%" stopColor="#FFF1F2" />
              <stop offset="22%" stopColor="#FDA4AF" />
              <stop offset="50%" stopColor="#E11D48" />
              <stop offset="78%" stopColor="#BE123C" />
              <stop offset="100%" stopColor="#881337" />
            </>
          ),
          innerStops: (
            <>
              <stop offset="0%" stopColor="rgba(255,241,242,0.52)" />
              <stop offset="52%" stopColor="rgba(251,113,133,0.22)" />
              <stop offset="100%" stopColor="rgba(136,19,55,0.34)" />
            </>
          ),
          textClass: 'text-[#FB7185]',
          tooltipBorder: 'border-[#E11D48]/65 bg-[#240711]/95 text-[#FFE4E6]',
          showSparkles: 2 as const,
        };
      case 'collaborator':
        return {
          title: 'Colaborador de Sound Lab Beats · Verificación Oficial Esmeralda',
          shortLabel: 'Colaborador de Sound Lab Beats',
          sealPath: SEAL_PATHS.collaborator,
          wrapperAnim: 'slb-badge-emerald',
          shimmerAnim: 'slb-shimmer-emerald',
          borderStroke: '#D1FAE5',
          borderWidth: '0.85',
          innerRingRadius: 7.45,
          innerRingStroke: 'rgba(209,250,229,0.58)',
          checkStroke: '#FFFFFF',
          checkShadow: 'rgba(6, 78, 59, 0.8)',
          stops: (
            <>
              <stop offset="0%" stopColor="#ECFDF5" />
              <stop offset="22%" stopColor="#6EE7B7" />
              <stop offset="52%" stopColor="#10B981" />
              <stop offset="80%" stopColor="#059669" />
              <stop offset="100%" stopColor="#047857" />
            </>
          ),
          innerStops: (
            <>
              <stop offset="0%" stopColor="rgba(236,253,245,0.48)" />
              <stop offset="55%" stopColor="rgba(52,211,153,0.22)" />
              <stop offset="100%" stopColor="rgba(4,120,87,0.3)" />
            </>
          ),
          textClass: 'text-[#34D399]',
          tooltipBorder: 'border-[#10B981]/60 bg-[#062018]/95 text-[#D1FAE5]',
          showSparkles: 2 as const,
        };
      case 'enterprise':
        return {
          title: 'Verificación Oro – Plan Enterprise',
          shortLabel: 'Plan Enterprise',
          sealPath: SEAL_PATHS.enterprise,
          wrapperAnim: 'slb-badge-gold',
          shimmerAnim: 'slb-shimmer-gold',
          borderStroke: '#FEF08A',
          borderWidth: '0.8',
          innerRingRadius: 7.4,
          innerRingStroke: 'rgba(254,249,195,0.45)',
          checkStroke: '#FFFFFF',
          checkShadow: 'rgba(120, 53, 15, 0.65)',
          stops: (
            <>
              <stop offset="0%" stopColor="#FEF9C3" />
              <stop offset="28%" stopColor="#FACC15" />
              <stop offset="68%" stopColor="#D97706" />
              <stop offset="100%" stopColor="#78350F" />
            </>
          ),
          innerStops: (
            <>
              <stop offset="0%" stopColor="rgba(254,249,195,0.38)" />
              <stop offset="100%" stopColor="rgba(180,83,9,0.12)" />
            </>
          ),
          textClass: 'text-[#FBBF24]',
          tooltipBorder: 'border-[#F59E0B]/55 bg-[#1A1408]/95 text-[#FDE68A]',
          showSparkles: 1 as const,
        };
      case 'pro':
        return {
          title: 'Verificación Plata – Plan Pro',
          shortLabel: 'Plan Pro',
          sealPath: SEAL_PATHS.pro,
          wrapperAnim: 'slb-badge-silver',
          shimmerAnim: 'slb-shimmer-silver',
          borderStroke: '#FFFFFF',
          borderWidth: '0.8',
          innerRingRadius: 7.45,
          innerRingStroke: 'rgba(255,255,255,0.48)',
          checkStroke: '#0F172A',
          checkShadow: 'rgba(255, 255, 255, 0.55)',
          stops: (
            <>
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="32%" stopColor="#E2E8F0" />
              <stop offset="70%" stopColor="#94A3B8" />
              <stop offset="100%" stopColor="#475569" />
            </>
          ),
          innerStops: (
            <>
              <stop offset="0%" stopColor="rgba(255,255,255,0.45)" />
              <stop offset="100%" stopColor="rgba(100,116,139,0.12)" />
            </>
          ),
          textClass: 'text-[#E2E8F0]',
          tooltipBorder: 'border-[#94A3B8]/55 bg-[#111827]/95 text-[#F1F5F9]',
          showSparkles: 1 as const,
        };
      case 'basic':
      default:
        return {
          title: 'Verificación Bronce – Plan Básico',
          shortLabel: 'Plan Básico',
          sealPath: SEAL_PATHS.basic,
          wrapperAnim: 'slb-badge-bronze',
          shimmerAnim: 'slb-shimmer-bronze',
          borderStroke: '#FED7AA',
          borderWidth: '0.75',
          innerRingRadius: 7.6,
          innerRingStroke: 'rgba(254,215,170,0.32)',
          checkStroke: '#FFF7ED',
          checkShadow: 'rgba(67, 20, 7, 0.55)',
          stops: (
            <>
              <stop offset="0%" stopColor="#FED7AA" />
              <stop offset="30%" stopColor="#E08947" />
              <stop offset="72%" stopColor="#B45309" />
              <stop offset="100%" stopColor="#7C2D12" />
            </>
          ),
          innerStops: (
            <>
              <stop offset="0%" stopColor="rgba(254,215,170,0.28)" />
              <stop offset="100%" stopColor="rgba(124,45,18,0.1)" />
            </>
          ),
          textClass: 'text-[#FB923C]',
          tooltipBorder: 'border-[#EA580C]/50 bg-[#1F130B]/95 text-[#FED7AA]',
          showSparkles: 0 as const,
        };
    }
  };

  const config = getBadgeConfig();

  return (
    <span
      ref={containerRef}
      className={`relative inline-flex items-center gap-1 select-none align-middle shrink-0 group ${className}`}
      onClick={handleTap}
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
      title={config.title}
      role="button"
      tabIndex={0}
      aria-label={config.title}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${dimension} ${config.wrapperAnim} transition-transform duration-150 group-hover:scale-110 cursor-pointer overflow-visible`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
            {config.stops}
          </linearGradient>
          <linearGradient id={innerGradId} x1="5" y1="5" x2="19" y2="19" gradientUnits="userSpaceOnUse">
            {config.innerStops}
          </linearGradient>
          <linearGradient id={sheenGradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="rgba(255,255,255,0)" />
            <stop offset="50%" stopColor="rgba(255,255,255,0.65)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </linearGradient>
          <clipPath id={clipId}>
            <path d={config.sealPath} />
          </clipPath>
        </defs>

        {/* Stylized Circular Scalloped Seal Body */}
        <path
          d={config.sealPath}
          fill={`url(#${gradId})`}
          stroke={config.borderStroke}
          strokeWidth={config.borderWidth}
        />

        {/* Inner Metallic/Crystalline Bevel Ring */}
        <circle
          cx="12"
          cy="12"
          r={config.innerRingRadius}
          fill={`url(#${innerGradId})`}
          stroke={config.innerRingStroke}
          strokeWidth="0.55"
        />

        {/* Animated Material Light Sweep Clipped to Seal */}
        <g clipPath={`url(#${clipId})`}>
          <rect
            x="-6"
            y="-4"
            width="10"
            height="32"
            fill={`url(#${sheenGradId})`}
            className={config.shimmerAnim}
          />
        </g>

        {/* Subtle Checkmark Shadow for Crisp Legibility */}
        <path
          d="M8.1 12.45L10.75 15.1L16.15 9.45"
          stroke={config.checkShadow}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.45"
        />

        {/* Crisp Centered Checkmark (Chulito) */}
        <path
          d="M8.1 12.2L10.75 14.85L16.15 9.2"
          stroke={config.checkStroke}
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Animated Sparkle Glints (Silver/Gold get 1 subtle glint, Owner gets dual crystalline glints) */}
        {config.showSparkles >= 1 && (
          <path
            d="M18.6 3.1L19.05 4.45L20.4 4.9L19.05 5.35L18.6 6.7L18.15 5.35L16.8 4.9L18.15 4.45Z"
            fill="#FFFFFF"
            className="slb-sparkle-1"
          />
        )}
        {config.showSparkles >= 2 && (
          <path
            d="M5.2 16.8L5.55 17.85L6.6 18.2L5.55 18.55L5.2 19.6L4.85 18.55L3.8 18.2L4.85 17.85Z"
            fill="#E0F2FE"
            className="slb-sparkle-2"
          />
        )}
      </svg>

      {showLabel && (
        <span className={`text-[11px] font-medium ${config.textClass}`}>
          {config.shortLabel}
        </span>
      )}

      {/* Interactive Tooltip (Desktop Hover + Mobile Tap) */}
      {showTooltip && (
        <div
          role="tooltip"
          className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-medium shadow-xl backdrop-blur-md border animate-in fade-in zoom-in-95 pointer-events-none ${config.tooltipBorder}`}
        >
          <div className="flex items-center gap-1.5">
            <span>{config.title}</span>
          </div>
          <div
            className="absolute top-full left-1/2 -translate-x-1/2 -mt-1 border-4 border-transparent border-t-[#111119]"
            aria-hidden="true"
          />
        </div>
      )}
    </span>
  );
};
