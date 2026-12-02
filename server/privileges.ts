import type {
  CommercialPrivileges,
  ManualBadgeTier,
  SellerPlanConfig,
  SellerPlanTier,
  UserRole,
} from '../src/types.ts';

export const SELLER_TIER_ORDER: Record<SellerPlanTier, number> = {
  FREE: 0,
  BASIC: 1,
  PRO: 2,
  ENTERPRISE: 3,
};

export function normalizeSellerPlanTier(val: unknown): SellerPlanTier {
  const upper = String(val || '').toUpperCase();
  if (upper === 'BASIC' || upper === 'PRO' || upper === 'ENTERPRISE') {
    return upper;
  }
  return 'FREE';
}

export function getUnlockedTiersForEffectiveTier(
  effectiveTier: SellerPlanTier
): SellerPlanTier[] {
  switch (effectiveTier) {
    case 'ENTERPRISE':
      return ['FREE', 'BASIC', 'PRO', 'ENTERPRISE'];
    case 'PRO':
      return ['FREE', 'BASIC', 'PRO'];
    case 'BASIC':
      return ['FREE', 'BASIC'];
    default:
      return ['FREE'];
  }
}

export function getManualBadgeGrantedTier(
  manualBadgeTier: ManualBadgeTier | string | undefined | null
): SellerPlanTier {
  const normalized = String(manualBadgeTier || '').toLowerCase();
  switch (normalized) {
    case 'owner':
    case 'ruby':
    case 'collaborator':
    case 'enterprise':
      return 'ENTERPRISE';
    case 'pro':
      return 'PRO';
    case 'basic':
      return 'BASIC';
    default:
      return 'FREE';
  }
}

export function resolveCommercialPrivileges(params: {
  role?: UserRole | string;
  isOwnerAccount?: boolean;
  paidPlanTier?: SellerPlanTier | string | null;
  legacyPlanTier?: SellerPlanTier | string | null;
  manualBadgeTier?: ManualBadgeTier | string | null;
  customCommissionRate?: number | null;
  sellerPlans?: SellerPlanConfig[];
  globalCommissionRate?: number;
}): CommercialPrivileges {
  const isOwner =
    params.role === 'OWNER' || Boolean(params.isOwnerAccount);
  const manualNorm = params.manualBadgeTier
    ? String(params.manualBadgeTier).toLowerCase()
    : null;
  const isRubyBadge = !isOwner && manualNorm === 'ruby';
  const isOfficialCollaborator = !isOwner && manualNorm === 'collaborator';

  const paidPlanTier = normalizeSellerPlanTier(
    params.paidPlanTier ?? params.legacyPlanTier ?? (isOwner ? 'ENTERPRISE' : 'FREE')
  );

  if (isOwner) {
    return {
      effectivePlanTier: 'ENTERPRISE',
      paidPlanTier: 'ENTERPRISE',
      unlockedTiers: ['FREE', 'BASIC', 'PRO', 'ENTERPRISE'],
      isOfficialCollaborator: false,
      isRubyBadge: false,
      privilegeSource: 'owner',
      commissionRate: 0,
    };
  }

  if (isRubyBadge) {
    return {
      effectivePlanTier: 'ENTERPRISE',
      paidPlanTier,
      unlockedTiers: ['FREE', 'BASIC', 'PRO', 'ENTERPRISE'],
      isOfficialCollaborator: false,
      isRubyBadge: true,
      privilegeSource: 'ruby',
      commissionRate: 0,
    };
  }

  if (isOfficialCollaborator) {
    return {
      effectivePlanTier: 'ENTERPRISE',
      paidPlanTier,
      unlockedTiers: ['FREE', 'BASIC', 'PRO', 'ENTERPRISE'],
      isOfficialCollaborator: true,
      isRubyBadge: false,
      privilegeSource: 'collaborator',
      commissionRate: 0,
    };
  }

  const manualTier = getManualBadgeGrantedTier(params.manualBadgeTier);
  const effectivePlanTier: SellerPlanTier =
    SELLER_TIER_ORDER[manualTier] > SELLER_TIER_ORDER[paidPlanTier]
      ? manualTier
      : paidPlanTier;

  const unlockedTiers = getUnlockedTiersForEffectiveTier(effectivePlanTier);

  let privilegeSource: CommercialPrivileges['privilegeSource'] = 'free';
  if (
    SELLER_TIER_ORDER[manualTier] > 0 &&
    SELLER_TIER_ORDER[manualTier] >= SELLER_TIER_ORDER[paidPlanTier]
  ) {
    privilegeSource = 'manual_badge';
  } else if (SELLER_TIER_ORDER[paidPlanTier] > 0) {
    privilegeSource = 'paid_plan';
  }

  let commissionRate =
    typeof params.globalCommissionRate === 'number'
      ? params.globalCommissionRate
      : 10;

  if (
    typeof params.customCommissionRate === 'number' &&
    !Number.isNaN(params.customCommissionRate)
  ) {
    commissionRate = params.customCommissionRate;
  } else if (Array.isArray(params.sellerPlans)) {
    const plan = params.sellerPlans.find((p) => p.tier === effectivePlanTier);
    if (plan) {
      commissionRate = plan.commissionRate;
    }
  } else {
    if (effectivePlanTier === 'PRO' || effectivePlanTier === 'ENTERPRISE') {
      commissionRate = 0;
    } else if (effectivePlanTier === 'BASIC') {
      commissionRate = 8;
    } else {
      commissionRate = 15;
    }
  }

  return {
    effectivePlanTier,
    paidPlanTier,
    unlockedTiers,
    isOfficialCollaborator: false,
    privilegeSource,
    commissionRate,
  };
}
