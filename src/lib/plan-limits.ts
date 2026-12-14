export const FREE_TIER_LIMITS = {
  agents: 1,
  meetings: 1,
} as const;

export const PRO_TIER_LIMITS = {
  agents: 10,
  meetings: 30,
} as const;

export type GatedEntity = keyof typeof FREE_TIER_LIMITS;
