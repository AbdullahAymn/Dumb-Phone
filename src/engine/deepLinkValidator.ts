import type { GateMode, LockReason, ValidatedDeepLink } from './types';

const PACKAGE_NAME_REGEX = /^[a-zA-Z0-9._]{3,150}$/;
const ALLOWED_MODES = new Set<GateMode>(['base', 'overtime']);
const ALLOWED_REASONS = new Set<LockReason>(['cooldown', 'exhausted', 'gate']);

export function isValidPackageName(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.includes('..')) return false;
  return PACKAGE_NAME_REGEX.test(value);
}

/**
 * Strictly validates incoming `dumbphone://` deep links (OWASP M4).
 * Rejects path traversal, script injections, oversized strings, and unknown enums.
 */
export function validateDeepLinkUrl(rawUrl: string): ValidatedDeepLink | null {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 300) {
    return null;
  }
  const match = /^dumbphone:\/\/(gate|lock|unlock)(?:\?([^#]*))?$/i.exec(rawUrl.trim());
  if (!match) return null;

  const route = match[1]?.toLowerCase() as 'gate' | 'lock' | 'unlock';
  const query = match[2] ?? '';
  const params = new URLSearchParams(query);
  const pkg = params.get('pkg') ?? '';
  if (!isValidPackageName(pkg)) return null;

  if (route === 'unlock') {
    return { route: 'unlock', pkg };
  }

  if (route === 'gate') {
    const rawMode = (params.get('mode') ?? 'base').toLowerCase() as GateMode;
    if (!ALLOWED_MODES.has(rawMode)) return null;
    return { route: 'gate', pkg, mode: rawMode };
  }

  const rawReason = (params.get('reason') ?? 'cooldown').toLowerCase() as LockReason;
  if (!ALLOWED_REASONS.has(rawReason)) return null;
  return { route: 'lock', pkg, reason: rawReason };
}

export function validateDeepLinkParams(
  route: 'gate' | 'lock' | 'unlock',
  rawParams: { pkg?: unknown; mode?: unknown; reason?: unknown }
): ValidatedDeepLink | null {
  if (!isValidPackageName(rawParams.pkg)) return null;

  if (route === 'unlock') {
    return { route: 'unlock', pkg: rawParams.pkg };
  }

  if (route === 'gate') {
    const rawMode =
      typeof rawParams.mode === 'string' ? rawParams.mode.toLowerCase() : 'base';
    if (!ALLOWED_MODES.has(rawMode as GateMode)) return null;
    return { route: 'gate', pkg: rawParams.pkg, mode: rawMode as GateMode };
  }

  const rawReason =
    typeof rawParams.reason === 'string' ? rawParams.reason.toLowerCase() : 'cooldown';
  if (!ALLOWED_REASONS.has(rawReason as LockReason)) return null;
  return { route: 'lock', pkg: rawParams.pkg, reason: rawReason as LockReason };
}
