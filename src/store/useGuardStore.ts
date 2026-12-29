import { create } from 'zustand';
import {
  DEFAULT_CONFIG,
  DEFAULT_SENSITIVE_PACKAGES,
  MAX_FAVORITES,
  applyOrQueueRuleChange,
  assertCanGuardOrHide,
  cancelPendingRelaxation,
  cancelVacationBreak,
  completeGateAndStartSession,
  computeStateIntegrityTag,
  createClockAnchor,
  createInitialRuntimeState,
  ensureCurrentDay,
  isCriticalSystemPackage,
  isDefaultSensitiveFinancialPackage,
  isExceptionActiveForPackage,
  isVacationActiveNow,
  mutateVacationBreak,
  pauseActiveSession,
  promoteMatureRelaxations,
  readMonotonicClock,
  scheduleVacationBreak,
  tickActiveSession,
  triggerHardClose,
  activateEmergencyException,
  verifyStateIntegrityTag,
  type AppUsageEntry,
  type ClockAnchor,
  type DigestNotification,
  type DockIconsInfo,
  type ExceptionRecord,
  type GuardPersistedSnapshot,
  type GuardRulesConfig,
  type InstalledApp,
  type IntentReason,
  type PendingRelaxation,
  type PermissionStatus,
  type QuotaRuntimeState,
  type ThemeMode,
  type VacationBreak,
} from '../engine';
import { DumbPhoneService } from '../native/DumbPhoneService';

export interface GuardStoreState {
  hydrated: boolean;
  config: GuardRulesConfig;
  runtime: QuotaRuntimeState;
  exceptions: Record<string, ExceptionRecord>;
  upcomingVacation: VacationBreak | null;
  lastCompletedVacationEndWallMs: number | null;
  pendingRelaxations: PendingRelaxation[];
  clockAnchor: ClockAnchor;
  clockOffsetMs: number;
  clockTamperSuspected: boolean;
  installedApps: InstalledApp[];
  permissions: PermissionStatus;
  screenTimeMinutes: number;
  appUsageToday: AppUsageEntry[];
  dockIcons: DockIconsInfo;
  batteryLevel: number;
  digest: DigestNotification[];
  onboardingDone: boolean;
  setupPromptDismissedSession: boolean;

  hydrate(): Promise<void>;
  refreshDeviceState(): Promise<void>;
  completeOnboarding(): void;
  dismissSetupPromptForSession(): void;
  markOnboardingSeen(): Promise<void>;
  dismissSetupBanner(): Promise<void>;
  setTheme(theme: ThemeMode): Promise<void>;
  setAutoLaunch(enabled: boolean): Promise<void>;
  setPauseOnDailyLimit(enabled: boolean): Promise<void>;
  setNotificationShield(enabled: boolean): Promise<void>;
  setBankingSafeMode(enabled: boolean): Promise<void>;
  updateRule<
    K extends
      | 'baseQuotaSeconds'
      | 'cooldownSeconds'
      | 'maxOvertimeBursts'
      | 'overtimeUncapped'
      | 'exceptionLockoutSeconds'
      | 'minVacationLeadHours'
      | 'maxVacationHours'
      | 'vacationGapDays'
      | 'dailyScreenWarningMinutes'
      | 'shortsBlockerEnabled'
      | 'notificationShieldEnabled'
      | 'guardedPackages'
  >(
    key: K,
    newValue: GuardRulesConfig[K],
    nowMonoMs?: number
  ): Promise<{ appliedImmediately: boolean; direction: 'TIGHTEN' | 'RELAX' | 'NEUTRAL' }>;
  cancelRelaxation(key: string): Promise<void>;
  toggleFavorite(packageName: string): Promise<{ ok: boolean; error?: string }>;
  removeFavorite(packageName: string): Promise<void>;
  moveFavorite(packageName: string, direction: 'up' | 'down'): Promise<void>;
  clearFavorites(): Promise<void>;
  toggleHidden(packageName: string): Promise<{ ok: boolean; error?: string }>;
  renameApp(packageName: string, newLabel: string): Promise<void>;
  toggleLockedApp(
    packageName: string,
    appLabel: string
  ): Promise<{ ok: boolean; locked?: boolean; error?: string }>;
  toggleSensitiveApp(
    packageName: string
  ): Promise<{ ok: boolean; sensitive: boolean; error?: string }>;
  addGuardedApp(packageName: string): Promise<{ ok: boolean; error?: string }>;
  requestRemoveGuardedApp(packageName: string): Promise<{ appliedImmediately: boolean }>;
  startSessionFromGate(
    packageName: string,
    mode: 'base' | 'overtime',
    intent: IntentReason,
    bypassBoredom?: boolean,
    nowWallMs?: number,
    nowMonoMs?: number
  ): Promise<{ opened: boolean; reason?: string }>;
  pauseSession(): Promise<void>;
  tickSession(
    foregroundPackage: string,
    elapsedSeconds: number,
    nowWallMs?: number,
    nowMonoMs?: number
  ): Promise<{ hardClosed: boolean }>;
  forceHardClose(packageName: string): Promise<void>;
  requestEmergencyException(
    packageName: string,
    reason: string,
    nowMonoMs?: number
  ): Promise<{ ok: boolean; error?: string }>;
  bookVacation(
    startWallTimeMs: number,
    durationHours: number,
    nowWallMs?: number,
    nowMonoMs?: number
  ): Promise<{ ok: boolean; error?: string }>;
  shortenVacation(hoursToRemove: number): Promise<{ ok: boolean; error?: string }>;
  cancelVacation(): Promise<void>;
  clearDigest(): Promise<void>;
  wipeAllData(): Promise<void>;
  getDisplayLabel(packageName: string, fallback: string): string;
  getNowMonoMs(): number;
}

function buildSnapshot(state: GuardStoreState): GuardPersistedSnapshot {
  const base: Omit<GuardPersistedSnapshot, 'integrityTag'> = {
    config: state.config,
    runtime: state.runtime,
    exceptions: state.exceptions,
    upcomingVacation: state.upcomingVacation,
    lastCompletedVacationEndWallMs: state.lastCompletedVacationEndWallMs,
    pendingRelaxations: state.pendingRelaxations,
    clockAnchor: state.clockAnchor,
    clockTamperSuspected: state.clockTamperSuspected,
  };
  return {
    ...base,
    integrityTag: computeStateIntegrityTag(base),
  };
}

function initialSnapshot(): GuardPersistedSnapshot {
  const nowWall = Date.now();
  const base: Omit<GuardPersistedSnapshot, 'integrityTag'> = {
    config: { ...DEFAULT_CONFIG },
    runtime: createInitialRuntimeState(DEFAULT_CONFIG, nowWall),
    exceptions: {},
    upcomingVacation: null,
    lastCompletedVacationEndWallMs: null,
    pendingRelaxations: [],
    clockAnchor: createClockAnchor(nowWall, nowWall, 1, nowWall),
    clockTamperSuspected: false,
  };
  return {
    ...base,
    integrityTag: computeStateIntegrityTag(base),
  };
}

function pruneFavorites(
  favorites: readonly string[],
  apps: readonly InstalledApp[],
  hidden: readonly string[]
): string[] {
  if (apps.length === 0) return [...favorites];
  const installedSet = new Set(apps.map((a) => a.packageName));
  const hiddenSet = new Set(hidden);
  return favorites.filter((pkg) => installedSet.has(pkg) && !hiddenSet.has(pkg));
}

async function pullNativeRuntimeSnapshot(
  config: GuardRulesConfig,
  nowWallMs: number,
  nowMonoMs: number
): Promise<{ runtime: QuotaRuntimeState; exceptions: Record<string, ExceptionRecord> } | null> {
  const raw = await DumbPhoneService.loadSnapshotJson();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GuardPersistedSnapshot>;
    if (!parsed.runtime) return null;
    return {
      runtime: ensureCurrentDay(parsed.runtime, config, nowWallMs, nowMonoMs),
      exceptions: parsed.exceptions ?? {},
    };
  } catch {
    return null;
  }
}

async function persist(
  state: GuardStoreState,
  options?: { preserveNativeRuntime?: boolean }
): Promise<void> {
  let effectiveState = state;
  if (options?.preserveNativeRuntime) {
    const latest = await pullNativeRuntimeSnapshot(
      state.config,
      Date.now(),
      state.getNowMonoMs()
    );
    if (latest) {
      effectiveState = {
        ...state,
        runtime: latest.runtime,
        exceptions: latest.exceptions,
      };
    }
  }
  const snapshot = buildSnapshot(effectiveState);
  await DumbPhoneService.saveSnapshotJson(JSON.stringify(snapshot));
}

const seed = initialSnapshot();

export const useGuardStore = create<GuardStoreState>((set, get) => ({
  hydrated: false,
  config: seed.config,
  runtime: seed.runtime,
  exceptions: seed.exceptions,
  upcomingVacation: seed.upcomingVacation,
  lastCompletedVacationEndWallMs: seed.lastCompletedVacationEndWallMs,
  pendingRelaxations: seed.pendingRelaxations,
  clockAnchor: seed.clockAnchor,
  clockOffsetMs: 0,
  clockTamperSuspected: false,
  installedApps: [],
  permissions: {
    isDefaultHome: false,
    usageStatsGranted: true,
    accessibilityEnabled: false,
    overlayGranted: true,
    notificationListenerGranted: true,
    batteryOptimizationIgnored: false,
    developerOptionsEnabled: false,
    usbDebuggingEnabled: false,
  },
  screenTimeMinutes: 0,
  appUsageToday: [],
  dockIcons: {
    phoneIconUri: null,
    cameraIconUri: null,
    phoneLabel: 'Phone',
    cameraLabel: 'Camera',
  },
  batteryLevel: 100,
  digest: [],
  onboardingDone: false,
  setupPromptDismissedSession: false,

  async hydrate() {
    const [raw, apps, perms, digest, clock, dockIcons] = await Promise.all([
      DumbPhoneService.loadSnapshotJson(),
      DumbPhoneService.getInstalledApps(),
      DumbPhoneService.getPermissionStatus(),
      DumbPhoneService.getDigestNotifications(),
      DumbPhoneService.getMonotonicClock(),
      DumbPhoneService.getDockIcons(),
    ]);

    const nowWall = clock.wallTimeMs;
    const nowMono = clock.cumulativeElapsedMs;

    if (raw) {
      try {
        const parsed = JSON.parse(raw) as GuardPersistedSnapshot;
        const intact = verifyStateIntegrityTag(parsed);
        const clockRead = readMonotonicClock(
          parsed.clockAnchor,
          nowWall,
          clock.elapsedRealtimeMs,
          clock.bootCount
        );
        const effectiveMono = clockRead.tamperSuspected
          ? parsed.clockAnchor.cumulativeElapsedMs
          : clockRead.effectiveCumulativeMs;
        const clockOffsetMs = effectiveMono - Date.now();

        const rawSensitive = Array.isArray(parsed.config?.sensitivePackages)
          ? parsed.config.sensitivePackages
          : [];
        const mergedSensitive = Array.from(
          new Set([...DEFAULT_SENSITIVE_PACKAGES, ...rawSensitive])
        );
        const sensitiveSet = new Set(mergedSensitive.map((p) => p.toLowerCase()));
        const mergedConfig: GuardRulesConfig = {
          ...DEFAULT_CONFIG,
          ...parsed.config,
          lockedPackages: Array.isArray(parsed.config?.lockedPackages)
            ? parsed.config.lockedPackages
            : [],
          bankingSafeMode: parsed.config?.bankingSafeMode ?? true,
          sensitivePackages: mergedSensitive,
          guardedPackages: (
            Array.isArray(parsed.config?.guardedPackages)
              ? parsed.config.guardedPackages
              : DEFAULT_CONFIG.guardedPackages
          ).filter(
            (p) =>
              !isDefaultSensitiveFinancialPackage(p) && !sensitiveSet.has(p.toLowerCase())
          ),
          hasSeenOnboarding: Boolean(parsed.config?.hasSeenOnboarding),
          setupBannerDismissed: Boolean(parsed.config?.setupBannerDismissed),
        };
        const rawPending = (parsed.pendingRelaxations ?? []).filter(
          (item) => item.key !== 'notificationShieldEnabled'
        );
        const promoted = promoteMatureRelaxations(
          mergedConfig,
          rawPending,
          effectiveMono
        );
        const prunedFavorites = pruneFavorites(
          promoted.config.favoritePackages,
          apps,
          promoted.config.hiddenPackages
        );
        const cleanedConfig: GuardRulesConfig = {
          ...promoted.config,
          favoritePackages: prunedFavorites,
        };
        const nextRuntime = ensureCurrentDay(
          parsed.runtime ?? createInitialRuntimeState(cleanedConfig, nowWall),
          cleanedConfig,
          nowWall,
          effectiveMono
        );

        let upcomingVacation = parsed.upcomingVacation ?? null;
        let lastCompletedVacationEndWallMs = parsed.lastCompletedVacationEndWallMs ?? null;
        if (
          upcomingVacation &&
          !upcomingVacation.cancelled &&
          nowWall >= upcomingVacation.endWallTimeMs
        ) {
          lastCompletedVacationEndWallMs = upcomingVacation.endWallTimeMs;
          upcomingVacation = null;
        }

        const usage = await DumbPhoneService.getTodayUsageBreakdown(
          cleanedConfig.dayResetHour
        );
        const screenTimeMinutes = Math.floor(usage.totalSeconds / 60);
        const batteryLevel = await DumbPhoneService.getBatteryLevel();

        set({
          hydrated: true,
          config: cleanedConfig,
          runtime: nextRuntime,
          exceptions: parsed.exceptions ?? {},
          upcomingVacation,
          lastCompletedVacationEndWallMs,
          pendingRelaxations: promoted.pendingRelaxations,
          clockAnchor: clockRead.tamperSuspected
            ? parsed.clockAnchor
            : createClockAnchor(nowWall, clock.elapsedRealtimeMs, clock.bootCount, effectiveMono),
          clockOffsetMs,
          clockTamperSuspected: !intact || clockRead.tamperSuspected || clock.tamperSuspected,
          installedApps: apps,
          permissions: perms,
          screenTimeMinutes,
          appUsageToday: usage.apps,
          dockIcons,
          batteryLevel,
          digest,
        });
        await persist(get(), { preserveNativeRuntime: true });
        void DumbPhoneService.syncGuardServices();
        return;
      } catch {
        // Fall through cleanly to fresh defaults rather than crashing launcher
      }
    }

    const fresh = initialSnapshot();
    const usage = await DumbPhoneService.getTodayUsageBreakdown(
      fresh.config.dayResetHour
    );
    const screenTimeMinutes = Math.floor(usage.totalSeconds / 60);
    const batteryLevel = await DumbPhoneService.getBatteryLevel();
    set({
      hydrated: true,
      config: fresh.config,
      runtime: ensureCurrentDay(fresh.runtime, fresh.config, nowWall, nowMono),
      exceptions: {},
      upcomingVacation: null,
      lastCompletedVacationEndWallMs: null,
      pendingRelaxations: [],
      clockAnchor: createClockAnchor(nowWall, clock.elapsedRealtimeMs, clock.bootCount, nowMono),
      clockOffsetMs: nowMono - Date.now(),
      clockTamperSuspected: clock.tamperSuspected,
      installedApps: apps,
      permissions: perms,
      screenTimeMinutes,
      appUsageToday: usage.apps,
      dockIcons,
      batteryLevel,
      digest,
    });
    await persist(get());
    void DumbPhoneService.syncGuardServices();
  },

  async refreshDeviceState() {
    const [apps, perms, digest, usage, batteryLevel, clock, dockIcons] = await Promise.all([
      DumbPhoneService.getInstalledApps(),
      DumbPhoneService.getPermissionStatus(),
      DumbPhoneService.getDigestNotifications(),
      DumbPhoneService.getTodayUsageBreakdown(get().config.dayResetHour),
      DumbPhoneService.getBatteryLevel(),
      DumbPhoneService.getMonotonicClock(),
      DumbPhoneService.getDockIcons(),
    ]);
    const current = get().config;
    const prunedFavorites = pruneFavorites(current.favoritePackages, apps, current.hiddenPackages);
    const favsChanged = prunedFavorites.length !== current.favoritePackages.length;
    const nextConfig = favsChanged ? { ...current, favoritePackages: prunedFavorites } : current;
    const clockOffsetMs = clock.cumulativeElapsedMs - Date.now();
    const latestRuntime = await pullNativeRuntimeSnapshot(
      nextConfig,
      clock.wallTimeMs,
      clock.cumulativeElapsedMs
    );

    set({
      config: nextConfig,
      runtime: latestRuntime?.runtime ?? get().runtime,
      exceptions: latestRuntime?.exceptions ?? get().exceptions,
      installedApps: apps,
      permissions: perms,
      digest,
      screenTimeMinutes: Math.floor(usage.totalSeconds / 60),
      appUsageToday: usage.apps,
      dockIcons,
      batteryLevel,
      clockOffsetMs,
      clockTamperSuspected: get().clockTamperSuspected || clock.tamperSuspected,
    });
    if (favsChanged) {
      await persist(get(), { preserveNativeRuntime: true });
    }
    void DumbPhoneService.syncGuardServices();
  },

  completeOnboarding() {
    set({ onboardingDone: true });
  },

  dismissSetupPromptForSession() {
    set({ setupPromptDismissedSession: true });
  },

  async markOnboardingSeen() {
    if (get().config.hasSeenOnboarding) return;
    set((s) => ({
      onboardingDone: true,
      config: { ...s.config, hasSeenOnboarding: true },
    }));
    await persist(get(), { preserveNativeRuntime: true });
  },

  async dismissSetupBanner() {
    set((s) => ({ config: { ...s.config, setupBannerDismissed: true } }));
    await persist(get(), { preserveNativeRuntime: true });
  },

  async setTheme(theme) {
    set((s) => ({ config: { ...s.config, theme } }));
    await persist(get(), { preserveNativeRuntime: true });
  },

  async setAutoLaunch(enabled) {
    set((s) => ({ config: { ...s.config, autoLaunchOnUniqueMatch: enabled } }));
    await persist(get(), { preserveNativeRuntime: true });
  },

  async setPauseOnDailyLimit(enabled) {
    set((s) => ({ config: { ...s.config, pauseOnDailyLimitExceeded: enabled } }));
    await persist(get(), { preserveNativeRuntime: true });
  },

  async setNotificationShield(enabled) {
    set((s) => ({
      config: { ...s.config, notificationShieldEnabled: enabled },
      pendingRelaxations: cancelPendingRelaxation(
        s.pendingRelaxations,
        'notificationShieldEnabled'
      ),
    }));
    await persist(get(), { preserveNativeRuntime: true });
  },

  async setBankingSafeMode(enabled) {
    set((s) => ({
      config: { ...s.config, bankingSafeMode: enabled },
    }));
    await persist(get(), { preserveNativeRuntime: true });
    await DumbPhoneService.syncGuardServices();
  },

  async updateRule(key, newValue, nowMonoMs) {
    const s = get();
    const effectiveMono = nowMonoMs ?? s.getNowMonoMs();
    const result = applyOrQueueRuleChange({
      config: s.config,
      pendingRelaxations: s.pendingRelaxations,
      key,
      newValue,
      nowMonoMs: effectiveMono,
    });
    set({
      config: result.config,
      pendingRelaxations: result.pendingRelaxations,
    });
    await persist(get(), { preserveNativeRuntime: true });
    return { appliedImmediately: result.appliedImmediately, direction: result.direction };
  },

  async cancelRelaxation(key) {
    set((s) => ({
      pendingRelaxations: cancelPendingRelaxation(s.pendingRelaxations, key),
    }));
    await persist(get(), { preserveNativeRuntime: true });
  },

  async toggleFavorite(packageName) {
    const s = get();
    if (s.config.favoritePackages.includes(packageName)) {
      set({
        config: {
          ...s.config,
          favoritePackages: s.config.favoritePackages.filter((p) => p !== packageName),
        },
      });
      await persist(get(), { preserveNativeRuntime: true });
      return { ok: true };
    }
    if (s.config.favoritePackages.length >= MAX_FAVORITES) {
      return {
        ok: false,
        error: `Favorites are limited to ${MAX_FAVORITES} apps on Home Screen.`,
      };
    }
    set({
      config: {
        ...s.config,
        favoritePackages: [...s.config.favoritePackages, packageName],
      },
    });
    await persist(get(), { preserveNativeRuntime: true });
    return { ok: true };
  },

  async removeFavorite(packageName) {
    set((s) => ({
      config: {
        ...s.config,
        favoritePackages: s.config.favoritePackages.filter((p) => p !== packageName),
      },
    }));
    await persist(get(), { preserveNativeRuntime: true });
  },

  async moveFavorite(packageName, direction) {
    const favs = [...get().config.favoritePackages];
    const idx = favs.indexOf(packageName);
    if (idx === -1) return;
    const target = direction === 'up' ? idx - 1 : idx + 1;
    if (target < 0 || target >= favs.length) return;
    const a = favs[idx]!;
    const b = favs[target]!;
    favs[idx] = b;
    favs[target] = a;
    set((s) => ({ config: { ...s.config, favoritePackages: favs } }));
    await persist(get(), { preserveNativeRuntime: true });
  },

  async clearFavorites() {
    set((s) => ({ config: { ...s.config, favoritePackages: [] } }));
    await persist(get(), { preserveNativeRuntime: true });
  },

  async toggleHidden(packageName) {
    const s = get();
    if (s.config.hiddenPackages.includes(packageName)) {
      set({
        config: {
          ...s.config,
          hiddenPackages: s.config.hiddenPackages.filter((p) => p !== packageName),
        },
      });
      await persist(get(), { preserveNativeRuntime: true });
      return { ok: true };
    }
    try {
      assertCanGuardOrHide(packageName, 'hide');
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Protected system app.' };
    }
    set({
      config: {
        ...s.config,
        hiddenPackages: [...s.config.hiddenPackages, packageName],
        favoritePackages: s.config.favoritePackages.filter((p) => p !== packageName),
      },
    });
    await persist(get(), { preserveNativeRuntime: true });
    return { ok: true };
  },

  async renameApp(packageName, newLabel) {
    const clean = newLabel.trim().slice(0, 40);
    set((s) => {
      const next = { ...s.config.renamedApps };
      if (!clean) {
        delete next[packageName];
      } else {
        next[packageName] = clean;
      }
      return { config: { ...s.config, renamedApps: next } };
    });
    await persist(get(), { preserveNativeRuntime: true });
  },

  async toggleLockedApp(packageName, appLabel) {
    if (isCriticalSystemPackage(packageName)) {
      return { ok: false, error: 'Protected system app cannot be locked.' };
    }
    const isSecure = await DumbPhoneService.isDeviceSecure();
    if (!isSecure) {
      return {
        ok: false,
        error: 'Set up a device PIN, pattern, or fingerprint in Android Settings first.',
      };
    }
    const auth = await DumbPhoneService.authenticateBiometric(packageName, appLabel);
    if (!auth.authenticated) {
      return {
        ok: false,
        error: auth.error === 'CANCELLED' ? 'Verification cancelled.' : (auth.error ?? 'Authentication failed.'),
      };
    }
    const currentlyLocked = get().config.lockedPackages.includes(packageName);
    set((s) => ({
      config: {
        ...s.config,
        lockedPackages: currentlyLocked
          ? s.config.lockedPackages.filter((p) => p !== packageName)
          : [...s.config.lockedPackages, packageName],
      },
    }));
    await persist(get(), { preserveNativeRuntime: true });
    return { ok: true, locked: !currentlyLocked };
  },

  async toggleSensitiveApp(packageName) {
    const s = get();
    const isBuiltIn = isDefaultSensitiveFinancialPackage(packageName);
    const isCurrentlySensitive =
      isBuiltIn || s.config.sensitivePackages.includes(packageName);

    if (isCurrentlySensitive && isBuiltIn) {
      return {
        ok: false,
        sensitive: true,
        error: 'Built-in banking & payment apps stay permanently protected.',
      };
    }

    if (isCurrentlySensitive) {
      set((prev) => ({
        config: {
          ...prev.config,
          sensitivePackages: prev.config.sensitivePackages.filter((p) => p !== packageName),
        },
      }));
      await persist(get(), { preserveNativeRuntime: true });
      return { ok: true, sensitive: false };
    }

    set((prev) => ({
      config: {
        ...prev.config,
        sensitivePackages: [...prev.config.sensitivePackages, packageName],
        guardedPackages: prev.config.guardedPackages.filter((p) => p !== packageName),
      },
    }));
    await persist(get(), { preserveNativeRuntime: true });
    return { ok: true, sensitive: true };
  },

  async addGuardedApp(packageName) {
    if (isCriticalSystemPackage(packageName)) {
      return { ok: false, error: 'Protected system app cannot be guarded.' };
    }
    if (
      isDefaultSensitiveFinancialPackage(packageName) ||
      get().config.sensitivePackages.includes(packageName)
    ) {
      return { ok: false, error: 'Sensitive banking/payment apps cannot be guarded.' };
    }
    const s = get();
    if (s.config.guardedPackages.includes(packageName)) {
      return { ok: true };
    }
    const nextGuarded = [...s.config.guardedPackages, packageName];
    await get().updateRule('guardedPackages', nextGuarded);
    return { ok: true };
  },

  async requestRemoveGuardedApp(packageName) {
    const nextGuarded = get().config.guardedPackages.filter((p) => p !== packageName);
    const res = await get().updateRule('guardedPackages', nextGuarded);
    return { appliedImmediately: res.appliedImmediately };
  },

  async startSessionFromGate(
    packageName,
    mode,
    intent,
    bypassBoredom = false,
    nowWallMs = Date.now(),
    nowMonoMs
  ) {
    const s = get();
    const effectiveMono = nowMonoMs ?? s.getNowMonoMs();
    const latest = await pullNativeRuntimeSnapshot(s.config, nowWallMs, effectiveMono);
    const freshRuntime = latest?.runtime ?? s.runtime;
    const res = completeGateAndStartSession({
      packageName,
      intent,
      mode,
      runtime: freshRuntime,
      config: s.config,
      nowWallMs,
      nowMonoMs: effectiveMono,
      bypassBoredom,
    });
    set({
      runtime: res.runtime,
      exceptions: latest?.exceptions ?? s.exceptions,
    });
    await persist(get(), { preserveNativeRuntime: false });
    return { opened: res.opened, reason: res.reason };
  },

  async pauseSession() {
    set((s) => ({ runtime: pauseActiveSession(s.runtime) }));
    await persist(get());
  },

  async tickSession(foregroundPackage, elapsedSeconds, nowWallMs = Date.now(), nowMonoMs) {
    const s = get();
    const effectiveMono = nowMonoMs ?? s.getNowMonoMs();
    if (
      isVacationActiveNow(s.upcomingVacation, nowWallMs) ||
      isExceptionActiveForPackage(s.exceptions, foregroundPackage, effectiveMono)
    ) {
      return { hardClosed: false };
    }
    const res = tickActiveSession({
      runtime: s.runtime,
      config: s.config,
      elapsedSeconds,
      isScreenInteractive: true,
      isKeyguardLocked: false,
      foregroundPackage,
      nowWallMs,
      nowMonoMs: effectiveMono,
    });
    set({ runtime: res.runtime });
    await persist(get());
    return { hardClosed: res.hardClosed };
  },

  async forceHardClose(packageName) {
    const nowWall = Date.now();
    const nowMono = get().getNowMonoMs();
    set((s) => ({
      runtime: triggerHardClose(s.runtime, s.config, packageName, nowWall, nowMono),
    }));
    await persist(get());
  },

  async requestEmergencyException(packageName, reason, nowMonoMs) {
    const s = get();
    try {
      const res = activateEmergencyException({
        exceptions: s.exceptions,
        packageName,
        reason,
        config: s.config,
        nowMonoMs: nowMonoMs ?? s.getNowMonoMs(),
      });
      if (!res.ok) return { ok: false, error: res.error };
      set({ exceptions: res.exceptions });
      await persist(get());
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Exception rejected.' };
    }
  },

  async bookVacation(startWallTimeMs, durationHours, nowWallMs = Date.now(), nowMonoMs) {
    const s = get();
    const res = scheduleVacationBreak({
      id: `vac-${nowWallMs}`,
      nowWallMs,
      nowMonoMs: nowMonoMs ?? s.getNowMonoMs(),
      startWallTimeMs,
      durationHours,
      config: s.config,
      existingUpcoming: s.upcomingVacation,
      lastCompletedEndWallMs: s.lastCompletedVacationEndWallMs,
    });
    if (!res.ok) return { ok: false, error: res.error };
    set({ upcomingVacation: res.vacation });
    await persist(get(), { preserveNativeRuntime: true });
    return { ok: true };
  },

  async shortenVacation(hoursToRemove) {
    const s = get();
    if (!s.upcomingVacation) return { ok: false, error: 'No scheduled break to shorten.' };
    const res = mutateVacationBreak({
      vacation: s.upcomingVacation,
      newDurationHours: Math.max(1, s.upcomingVacation.durationHours - hoursToRemove),
    });
    if (!res.ok) return { ok: false, error: res.error };
    set({ upcomingVacation: res.vacation });
    await persist(get(), { preserveNativeRuntime: true });
    return { ok: true };
  },

  async cancelVacation() {
    const s = get();
    if (!s.upcomingVacation) return;
    set({ upcomingVacation: cancelVacationBreak(s.upcomingVacation) });
    await persist(get(), { preserveNativeRuntime: true });
  },

  async clearDigest() {
    await DumbPhoneService.clearDigestNotifications();
    set({ digest: [] });
  },

  async wipeAllData() {
    await DumbPhoneService.wipeAllData();
    const clock = await DumbPhoneService.getMonotonicClock();
    const fresh = initialSnapshot();
    const anchor = createClockAnchor(
      clock.wallTimeMs,
      clock.elapsedRealtimeMs,
      clock.bootCount,
      clock.cumulativeElapsedMs
    );
    set({
      config: fresh.config,
      runtime: fresh.runtime,
      exceptions: {},
      upcomingVacation: null,
      lastCompletedVacationEndWallMs: null,
      pendingRelaxations: [],
      clockAnchor: anchor,
      clockOffsetMs: clock.cumulativeElapsedMs - Date.now(),
      clockTamperSuspected: false,
      digest: [],
    });
    await persist(get());
  },

  getDisplayLabel(packageName, fallback) {
    return get().config.renamedApps[packageName] ?? fallback;
  },

  getNowMonoMs() {
    return Math.max(0, Date.now() + get().clockOffsetMs);
  },
}));
