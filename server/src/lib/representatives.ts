export const representativeRoleCodes = [
  "super_administrator",
  "africa_director",
  "regional_director",
  "national_coordinator",
] as const;

export function canCountersign(roles: string[]) {
  return roles.some((role) => representativeRoleCodes.includes(role as (typeof representativeRoleCodes)[number]));
}
