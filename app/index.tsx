import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppActionMenuModal } from '../src/components/AppActionMenuModal';
import { DockAppButton } from '../src/components/DockIcons';
import { HairlineProgressBar } from '../src/components/HairlineProgressBar';
import { MonospaceTimer } from '../src/components/MonospaceTimer';
import { ScreenContainer } from '../src/components/ScreenContainer';
import {
  evaluateSocialAccess,
  formatDurationShort,
  formatMMSS,
  getAppRemainingSummary,
  isExceptionActiveForPackage,
  isVacationActiveNow,
  type InstalledApp,
} from '../src/engine';
import { DumbPhoneService } from '../src/native/DumbPhoneService';
import { useGuardStore } from '../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../src/theme/tokens';

function formatClock(now: Date): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function formatDate(now: Date): string {
  return now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

export default function HomeScreen() {
  const router = useRouter();
  const [now, setNow] = useState(() => new Date());
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [menuApp, setMenuApp] = useState<InstalledApp | null>(null);

  const config = useGuardStore((s) => s.config);
  const runtime = useGuardStore((s) => s.runtime);
  const exceptions = useGuardStore((s) => s.exceptions);
  const installedApps = useGuardStore((s) => s.installedApps);
  const permissions = useGuardStore((s) => s.permissions);
  const screenTimeMinutes = useGuardStore((s) => s.screenTimeMinutes);
  const appUsageToday = useGuardStore((s) => s.appUsageToday);
  const dockIcons = useGuardStore((s) => s.dockIcons);
  const batteryLevel = useGuardStore((s) => s.batteryLevel);
  const upcomingVacation = useGuardStore((s) => s.upcomingVacation);
  const clockTamperSuspected = useGuardStore((s) => s.clockTamperSuspected);
  const refreshDeviceState = useGuardStore((s) => s.refreshDeviceState);
  const dismissSetupBanner = useGuardStore((s) => s.dismissSetupBanner);
  const getDisplayLabel = useGuardStore((s) => s.getDisplayLabel);
  const getNowMonoMs = useGuardStore((s) => s.getNowMonoMs);

  const tokens = getThemeTokens(config.theme);

  useFocusEffect(
    useCallback(() => {
      setNow(new Date());
      void refreshDeviceState();
      const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
      return () => sub.remove();
    }, [refreshDeviceState])
  );

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setNow(new Date());
        void refreshDeviceState();
      }
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [refreshDeviceState]);

  const warningRatio =
    config.dailyScreenWarningMinutes > 0
      ? screenTimeMinutes / config.dailyScreenWarningMinutes
      : 0;
  const isExceeded = warningRatio >= 1;
  const isApproaching = warningRatio >= 0.8 && !isExceeded;
  const overMinutes = Math.max(0, screenTimeMinutes - config.dailyScreenWarningMinutes);
  const leftMinutes = Math.max(0, config.dailyScreenWarningMinutes - screenTimeMinutes);
  const barColor = isExceeded
    ? tokens.critical
    : isApproaching
      ? tokens.amber
      : tokens.textPrimary;

  const nowWallMs = now.getTime();
  const nowMonoMs = getNowMonoMs();

  const favorites = useMemo(() => {
    return config.favoritePackages.slice(0, 12).map((pkg) => {
      const found = installedApps.find((a) => a.packageName === pkg);
      const fallback = found?.label ?? pkg.split('.').pop() ?? pkg;
      return {
        app: found ?? { packageName: pkg, label: fallback, profileTag: 'personal' as const },
        packageName: pkg,
        label: getDisplayLabel(pkg, fallback),
      };
    });
  }, [config.favoritePackages, installedApps, getDisplayLabel]);

  const guardedAppsInstalled = useMemo(() => {
    return installedApps
      .filter((a) => config.guardedPackages.includes(a.packageName))
      .map((app) => ({
        app,
        label: getDisplayLabel(app.packageName, app.label),
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [installedApps, config.guardedPackages, getDisplayLabel]);

  const vacationActive = isVacationActiveNow(upcomingVacation, nowWallMs);
  const socialUsedSeconds = Math.max(0, config.baseQuotaSeconds - runtime.baseQuotaRemainingSeconds);
  const socialLeftSeconds = runtime.baseQuotaRemainingSeconds;
  const poolMinutes = Math.floor(socialLeftSeconds / 60);

  const toneColor = (tone: 'normal' | 'amber' | 'critical') => {
    if (tone === 'critical') return tokens.critical;
    if (tone === 'amber') return tokens.amber;
    return tokens.textSecondary;
  };

  const handleOpenApp = async (app: InstalledApp, label: string) => {
    setStatusMessage(null);
    if (config.lockedPackages.includes(app.packageName)) {
      const auth = await DumbPhoneService.authenticateBiometric(app.packageName, label);
      if (!auth.authenticated) {
        setStatusMessage(
          auth.error === 'CANCELLED' ? `Unlock cancelled for ${label}.` : `Authentication required for ${label}.`
        );
        return;
      }
    }

    const wall = Date.now();
    const mono = getNowMonoMs();
    const decision = evaluateSocialAccess({
      packageName: app.packageName,
      runtime,
      config,
      nowWallMs: wall,
      nowMonoMs: mono,
      isVacationActive: isVacationActiveNow(upcomingVacation, wall),
      isExceptionActiveForPkg: isExceptionActiveForPackage(exceptions, app.packageName, mono),
    });

    if (decision.action === 'SHOW_LOCK_COOLDOWN') {
      router.push({ pathname: '/lock', params: { pkg: app.packageName, reason: 'cooldown' } });
      return;
    }
    if (decision.action === 'SHOW_LOCK_EXHAUSTED') {
      router.push({ pathname: '/lock', params: { pkg: app.packageName, reason: 'exhausted' } });
      return;
    }
    if (decision.action === 'SHOW_GATE_BASE') {
      router.push({ pathname: '/gate', params: { pkg: app.packageName, mode: 'base' } });
      return;
    }
    if (decision.action === 'SHOW_GATE_OVERTIME') {
      router.push({ pathname: '/gate', params: { pkg: app.packageName, mode: 'overtime' } });
      return;
    }

    if (isExceeded && config.pauseOnDailyLimitExceeded) {
      setStatusMessage(`Daily limit exceeded — 5s pause active on non-essential apps`);
      router.push({ pathname: '/gate', params: { pkg: app.packageName, mode: 'base' } });
      return;
    }

    const ok = await DumbPhoneService.launchApp(app.packageName, app.profileTag);
    if (!ok) {
      setStatusMessage(`Unable to open ${label}. Hold the app to remove or manage it.`);
    }
  };

  const openActionMenu = (app: InstalledApp) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setMenuApp(app);
  };

  return (
    <ScreenContainer tokens={tokens}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <MonospaceTimer value={formatClock(now)} color={tokens.textPrimary} size={48} />
          <Text style={[styles.dateText, { color: tokens.textSecondary }]}>
            {formatDate(now)} · {batteryLevel}%
          </Text>
        </View>

        <Pressable
          onPress={() => router.push('/hub/usage')}
          style={[styles.metricBlock, { borderTopColor: tokens.border }]}
        >
          <View style={styles.metricRow}>
            <Text style={[styles.metricLabel, { color: tokens.textSecondary }]}>Screen time</Text>
            <Text style={[styles.metricValue, { color: barColor }]}>
              {formatDurationShort(screenTimeMinutes * 60)}{' '}
              <Text style={{ color: tokens.textDisabled }}>
                / {formatDurationShort(config.dailyScreenWarningMinutes * 60)}
              </Text>
            </Text>
          </View>
          <View style={styles.barWrap}>
            <HairlineProgressBar percent={warningRatio * 100} color={barColor} tokens={tokens} />
          </View>
          <View style={styles.metricSubRow}>
            <Text style={[styles.captionMono, { color: tokens.textSecondary }]}>
              {isExceeded ? `+${overMinutes}m over limit` : `${leftMinutes}m left today`}
            </Text>
            <Text style={[styles.captionMono, { color: tokens.textSecondary }]}>Details →</Text>
          </View>
          <Text style={[styles.socialSummary, { color: tokens.textSecondary }]}>
            {vacationActive
              ? 'Social: Scheduled Break Active'
              : `Social: ${formatMMSS(socialUsedSeconds)} used · ${formatMMSS(socialLeftSeconds)} left`}
          </Text>
        </Pressable>

        {isExceeded ? (
          <View
            style={[
              styles.alertBox,
              { borderColor: tokens.critical, backgroundColor: tokens.elevated },
            ]}
          >
            <Text style={[styles.alertText, { color: tokens.critical }]}>
              Daily limit exceeded (+{overMinutes}m).{' '}
              {config.pauseOnDailyLimitExceeded
                ? '5s mindful pause active on non-essential apps.'
                : 'Wrap up non-essential apps.'}
            </Text>
          </View>
        ) : isApproaching ? (
          <View
            style={[
              styles.alertBox,
              { borderColor: tokens.amber, backgroundColor: tokens.elevated },
            ]}
          >
            <Text style={[styles.alertText, { color: tokens.amber }]}>
              Approaching daily limit ({Math.round(warningRatio * 100)}%). Wrap up soon.
            </Text>
          </View>
        ) : null}

        {clockTamperSuspected ? (
          <View
            style={[
              styles.alertBox,
              { borderColor: tokens.amber, backgroundColor: tokens.elevated },
            ]}
          >
            <Text style={[styles.alertText, { color: tokens.amber }]}>
              Clock change detected. Cooldowns frozen until automatic time is restored.
            </Text>
          </View>
        ) : null}

        {permissions.accessibilityEnabled || permissions.developerOptionsEnabled ? (
          <View
            style={[
              styles.setupBox,
              {
                borderColor: tokens.critical,
                backgroundColor: tokens.elevated,
              },
            ]}
          >
            <Text style={[styles.setupText, { color: tokens.critical }]}>
              InstaPay / Banking conflict:{' '}
              {[
                permissions.accessibilityEnabled ? 'Accessibility Service is ON' : null,
                permissions.developerOptionsEnabled ? 'Developer Options is ON' : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <View style={styles.setupActions}>
              {permissions.accessibilityEnabled ? (
                <Pressable
                  onPress={async () => {
                    await DumbPhoneService.disableAccessibilityService();
                    await refreshDeviceState();
                  }}
                  style={[
                    styles.setupBtn,
                    { backgroundColor: tokens.ctaBg, borderColor: tokens.ctaBg },
                  ]}
                >
                  <Text style={[styles.setupBtnText, { color: tokens.ctaFg }]}>
                    Turn Off Accessibility
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => router.push('/hub/banking')}
                style={[styles.setupBtn, { borderColor: tokens.critical }]}
              >
                <Text style={[styles.setupBtnText, { color: tokens.critical }]}>
                  Fix for InstaPay / Banks →
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {!config.setupBannerDismissed &&
        (!permissions.isDefaultHome || !permissions.usageStatsGranted) ? (
          <View
            style={[
              styles.setupBox,
              {
                borderColor: !permissions.isDefaultHome ? tokens.textPrimary : tokens.amber,
                backgroundColor: tokens.elevated,
              },
            ]}
          >
            <View style={styles.setupTopRow}>
              <Text style={[styles.setupText, { color: tokens.textPrimary }]}>
                {!permissions.isDefaultHome
                  ? 'Dumb-Phone is not your Default Launcher yet.'
                  : 'Enable Usage Access to track screen time & social quota.'}
              </Text>
              <Pressable onPress={() => void dismissSetupBanner()} hitSlop={10}>
                <Text style={{ color: tokens.textSecondary, fontFamily: MONO_FONT, fontSize: 12 }}>
                  ✕
                </Text>
              </Pressable>
            </View>
            <View style={styles.setupActions}>
              {!permissions.isDefaultHome ? (
                <Pressable
                  onPress={async () => {
                    await DumbPhoneService.openDefaultHomeSettings();
                    await refreshDeviceState();
                  }}
                  style={[
                    styles.setupBtn,
                    { backgroundColor: tokens.ctaBg, borderColor: tokens.ctaBg },
                  ]}
                >
                  <Text style={[styles.setupBtnText, { color: tokens.ctaFg }]}>
                    Set Default Home
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={async () => {
                    await DumbPhoneService.openUsageAccessSettings();
                    await refreshDeviceState();
                  }}
                  style={[
                    styles.setupBtn,
                    { backgroundColor: tokens.ctaBg, borderColor: tokens.ctaBg },
                  ]}
                >
                  <Text style={[styles.setupBtnText, { color: tokens.ctaFg }]}>
                    Enable Usage Access
                  </Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => router.push('/onboarding')}
                style={[styles.setupBtn, { borderColor: tokens.border }]}
              >
                <Text style={[styles.setupBtnText, { color: tokens.textSecondary }]}>
                  Open Setup →
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {guardedAppsInstalled.length > 0 ? (
          <View style={[styles.guardedBlock, { borderTopColor: tokens.border }]}>
            <Text style={[styles.favHeaderLabel, { color: tokens.textDisabled }]}>
              GUARDED APPS · REMAINING
            </Text>
            {guardedAppsInstalled.map(({ app, label }) => {
              const summary = getAppRemainingSummary({
                packageName: app.packageName,
                runtime,
                config,
                exceptions,
                upcomingVacation,
                appUsageToday,
                screenTimeMinutes,
                nowWallMs,
                nowMonoMs,
              });
              const isAppLocked = config.lockedPackages.includes(app.packageName);
              const usedPart =
                summary.usedTodaySeconds >= 60
                  ? `${formatDurationShort(summary.usedTodaySeconds)} used · `
                  : summary.usedTodaySeconds > 0
                    ? `${summary.usedTodaySeconds}s used · `
                    : '';
              return (
                <Pressable
                  key={`guarded-${app.packageName}-${app.profileTag ?? 'p'}`}
                  style={styles.guardedRow}
                  onPress={() => void handleOpenApp(app, label)}
                  onLongPress={() => openActionMenu(app)}
                  delayLongPress={650}
                >
                  <Text style={[styles.guardedName, { color: tokens.textPrimary }]} numberOfLines={1}>
                    {label}
                    {isAppLocked ? (
                      <Text style={{ color: tokens.amber, fontFamily: MONO_FONT, fontSize: 10 }}>
                        {' '}
                        [LOCK]
                      </Text>
                    ) : null}
                  </Text>
                  <Text
                    style={[
                      styles.guardedMeta,
                      { color: toneColor(summary.tone) },
                    ]}
                  >
                    {usedPart}
                    {summary.remainingText}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <View style={styles.favorites}>
          <View style={styles.favHeader}>
            <Text style={[styles.favHeaderLabel, { color: tokens.textDisabled }]}>
              FAVORITES (HOLD APP TO EDIT)
            </Text>
            <Pressable onPress={() => router.push('/hub/favorites')} hitSlop={8}>
              <Text style={[styles.favActionLink, { color: tokens.textSecondary }]}>
                Customize
              </Text>
            </Pressable>
          </View>

          {favorites.length === 0 ? (
            <Pressable
              onPress={() => router.push('/hub/favorites')}
              style={[styles.emptyFavBox, { borderColor: tokens.border }]}
            >
              <Text style={[styles.emptyFavText, { color: tokens.textSecondary }]}>
                + Add apps to your Home Screen
              </Text>
            </Pressable>
          ) : (
            favorites.map((item) => {
              const summary = getAppRemainingSummary({
                packageName: item.packageName,
                runtime,
                config,
                exceptions,
                upcomingVacation,
                appUsageToday,
                screenTimeMinutes,
                nowWallMs,
                nowMonoMs,
              });
              const isAppLocked = config.lockedPackages.includes(item.packageName);
              return (
                <Pressable
                  key={item.packageName}
                  style={styles.favRow}
                  onPress={() => void handleOpenApp(item.app, item.label)}
                  onLongPress={() => openActionMenu(item.app)}
                  delayLongPress={650}
                >
                  <Text style={[styles.favLabel, { color: tokens.textPrimary }]} numberOfLines={1}>
                    {item.label}
                    {isAppLocked ? (
                      <Text style={{ color: tokens.amber, fontFamily: MONO_FONT, fontSize: 10 }}>
                        {' '}
                        [LOCK]
                      </Text>
                    ) : null}
                  </Text>
                  <Text style={[styles.favRemaining, { color: toneColor(summary.tone) }]}>
                    {summary.remainingText}
                  </Text>
                </Pressable>
              );
            })
          )}

          {statusMessage ? (
            <Text style={[styles.statusNote, { color: tokens.amber }]}>{statusMessage}</Text>
          ) : null}
        </View>
      </ScrollView>

      <View style={[styles.dock, { borderTopColor: tokens.border }]}>
        <DockAppButton
          kind="phone"
          iconUri={dockIcons.phoneIconUri}
          label={dockIcons.phoneLabel}
          tokens={tokens}
          onPress={() => void DumbPhoneService.openDialer()}
        />

        <View style={styles.dockCenter}>
          <Pressable onPress={() => router.push('/drawer')} hitSlop={8}>
            <Text style={[styles.footerLink, { color: tokens.textSecondary }]}>↑ All Apps</Text>
          </Pressable>
          <Text style={{ color: tokens.border }}>·</Text>
          <Pressable onPress={() => router.push('/hub')} hitSlop={8}>
            <Text style={[styles.footerLinkMono, { color: tokens.textSecondary }]}>
              {vacationActive ? 'Break' : `Guard ${poolMinutes}m`}
            </Text>
          </Pressable>
        </View>

        <DockAppButton
          kind="camera"
          iconUri={dockIcons.cameraIconUri}
          label={dockIcons.cameraLabel}
          tokens={tokens}
          onPress={() => void DumbPhoneService.openCamera()}
        />
      </View>

      <AppActionMenuModal
        app={menuApp}
        tokens={tokens}
        onClose={() => setMenuApp(null)}
        onFeedback={(msg) => setStatusMessage(msg)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingBottom: 12 },
  header: { marginTop: 14 },
  dateText: { fontSize: 13, marginTop: 6 },
  metricBlock: { marginTop: 16, paddingTop: 14, borderTopWidth: 1 },
  metricRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  metricLabel: { fontSize: 13 },
  metricValue: { fontFamily: MONO_FONT, fontSize: 13, fontVariant: ['tabular-nums'] },
  barWrap: { marginTop: 8 },
  metricSubRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  captionMono: { fontFamily: MONO_FONT, fontSize: 11 },
  socialSummary: { fontFamily: MONO_FONT, fontSize: 11, marginTop: 4 },
  alertBox: { marginTop: 10, paddingVertical: 9, paddingHorizontal: 11, borderWidth: 1 },
  alertText: { fontSize: 12, lineHeight: 16 },
  setupBox: { marginTop: 10, padding: 11, borderWidth: 1, gap: 8 },
  setupTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  setupText: { fontSize: 12, fontWeight: '500', flex: 1 },
  setupActions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  setupBtn: { borderWidth: 1, paddingVertical: 8, paddingHorizontal: 11 },
  setupBtnText: { fontFamily: MONO_FONT, fontSize: 10.5 },
  guardedBlock: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, gap: 4 },
  guardedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 5,
    gap: 8,
  },
  guardedName: { fontSize: 13.5, flex: 1 },
  guardedMeta: { fontFamily: MONO_FONT, fontSize: 11, fontVariant: ['tabular-nums'] },
  favorites: { flex: 1, justifyContent: 'flex-end', paddingTop: 18, paddingBottom: 8 },
  favHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  favHeaderLabel: { fontFamily: MONO_FONT, fontSize: 10, letterSpacing: 0.8 },
  favActionLink: { fontFamily: MONO_FONT, fontSize: 11 },
  emptyFavBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingVertical: 18,
    alignItems: 'center',
    marginBottom: 4,
  },
  emptyFavText: { fontSize: 13 },
  favRow: {
    minHeight: 48,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  favLabel: { fontSize: 20, fontWeight: '400', letterSpacing: -0.2, flex: 1 },
  favRemaining: { fontFamily: MONO_FONT, fontSize: 11, fontVariant: ['tabular-nums'] },
  statusNote: { fontSize: 11, marginTop: 8 },
  dock: {
    borderTopWidth: 1,
    paddingTop: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dockCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  footerLink: { fontSize: 13, paddingVertical: 4 },
  footerLinkMono: { fontFamily: MONO_FONT, fontSize: 12, paddingVertical: 4 },
});
