export const Platform = {
  OS: 'android' as const,
  select: <T,>(map: { android?: T; ios?: T; default?: T }): T | undefined =>
    map.android ?? map.default,
};
