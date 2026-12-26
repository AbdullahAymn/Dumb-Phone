import { SHORTS_DETECTION_RULES } from './constants';
import { isCriticalSystemPackage } from './safetyAllowlist';
import type { AccessibilityNodeSnapshot } from './types';

export type ShortsInspectionResult = 'IGNORE' | 'ALLOW_LONG_FORM' | 'BLOCK_SHORT_FORM';

/**
 * Evaluates a lightweight Accessibility node snapshot to detect short-form video feeds.
 * OWASP M6 Privacy Invariant: immediately returns `IGNORE` whenever `isPassword` is true
 * or the package is on the immutable Critical System Allowlist.
 */
export function inspectShortFormNode(
  snapshot: AccessibilityNodeSnapshot,
  shortsBlockerEnabled: boolean
): ShortsInspectionResult {
  if (!shortsBlockerEnabled) return 'IGNORE';
  if (snapshot.isPassword) return 'IGNORE';
  if (isCriticalSystemPackage(snapshot.packageName)) return 'IGNORE';

  const rule = SHORTS_DETECTION_RULES[snapshot.packageName];
  if (!rule) return 'IGNORE';

  const viewIds = snapshot.viewIds ?? [];
  const descs = (snapshot.contentDescriptions ?? []).map((d) => d.toLowerCase());

  const matchesShortViewId = viewIds.some((id) => rule.viewIds.includes(id));
  const matchesShortDesc = descs.some((d) =>
    rule.contentDescHints.some((hint) => d.includes(hint))
  );

  if (matchesShortViewId || matchesShortDesc) {
    return 'BLOCK_SHORT_FORM';
  }

  const isLongForm = viewIds.some((id) =>
    rule.allowLongFormHints.some((hint) => id.includes(hint))
  );
  if (isLongForm) {
    return 'ALLOW_LONG_FORM';
  }

  return 'IGNORE';
}
