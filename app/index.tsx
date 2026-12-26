import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { DockAppButton } from '../src/components/DockIcons';
import { HairlineProgressBar } from '../src/components/HairlineProgressBar';
import { MonospaceTimer } from '../src/components/MonospaceTimer';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { formatDurationShort, formatMMSS, isVacationActiveNow } from '../src/engine';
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
  const [editingFavs, setEditingFavs] = useState(false);

  const config = useGuardStore((s) => s.config);
  const runtime = useGuardStore((s) => s.runtime);
  const installedApps = useGuardStore((s) => s.installedApps);
  const permissions = useGuardStore((s) => s.permissions);
  const screenTimeMinutes = useGuardStore((s) => s.screenTimeMinutes);
  const dockIcons = useGuardStore((s) => s.dockIcons);
  const batteryLevel = useGuardStore((s) => s.batteryLevel);
  const upcomingVacation = useGuardStore((s) => s.upcomingVacation);
  const clockTamperSuspected = useGuardStore((s) => s.clockTamperSuspected);
  const refreshDeviceState = useGuardStore((s) => s.refreshDeviceState);
  const removeFavorite = useGuardStore((s) => s.removeFavorite);
  const moveFavorite = useGuardStore((s) => s.moveFavorite);
  const getDisplayLabel = useGuardStore((s) => s.getDisplayLabel);

  const tokens = getThemeTokens(config.theme);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
      return () => sub.remove();
    }, [])
  );

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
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

  const favorites = useMemo(() => {
    return config.favoritePackages
      .filter((pkg) => !config.guardedPackages.includes(pkg))
      .slice(0, 7)
      .map((pkg) => {
        const found = installedApps.find((a) => a.packageName === pkg);
        const fallback = found?.label ?? pkg.split('.').pop() ?? pkg;
        return {
          packageName: pkg,
          label: getDisplayLabel(pkg, fallback),
        };
      });
  }, [config.favoritePackages, config.guardedPackages, installedApps, getDisplayLabel]);

  const vacationActive = isVacationActiveNow(upcomingVacation, now.getTime());
  const socialUsedSeconds = Math.max(0, config.baseQuotaSeconds - runtime.baseQuotaRemainingSeconds);
  const socialLeftSeconds = runtime.baseQuotaRemainingSeconds;
  const poolMinutes = Math.floor(socialLeftSeconds / 60);

  const handleLaunchFavorite = async (pkg: string, label: string) => {
    if (editingFavs) return;
    if (isExceeded && config.pauseOnDailyLimitExceeded) {
      setStatusMessage(`Daily limit exceeded — 5s pause active on non-essential apps`);
      router.push({ pathname: '/gate', params: { pkg, mode: 'base' } });
      return;
    }
    const ok = await DumbPhoneService.launchApp(pkg);
    if (!ok) {
      setStatusMessage(`Unable to open ${label}. Long-press or tap Customize to remove it.`);
    }
  };

  return (
    <ScreenContainer tokens={tokens}>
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
            {isExceeded
              ? `+${overMinutes}m over limit`
              : `${leftMinutes}m left today`}
          </Text>
          <Text style={[styles.captionMono, { color: tokens.textSecondary }]}>
            Details →
          </Text>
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

      {!permissions.accessibilityEnabled || !permissions.isDefaultHome ? (
        <View
          style={[
            styles.setupBox,
            {
              borderColor: !permissions.isDefaultHome ? tokens.textPrimary : tokens.amber,
              backgroundColor: tokens.elevated,
            },
          ]}
        >
          <Text style={[styles.setupText, { color: tokens.textPrimary }]}>
            {!permissions.isDefaultHome
              ? 'Dumb-Phone is not your Default Launcher yet.'
              : 'Accessibility guard is disabled.'}
          </Text>
          <View style={styles.setupActions}>
            {!permissions.isDefaultHome ? (
              <Pressable
                onPress={async () => {
                  await DumbPhoneService.openDefaultHomeSettings();
                  await refreshDeviceState();
                }}
                style={[styles.setupBtn, { backgroundColor: tokens.ctaBg, borderColor: tokens.ctaBg }]}
              >
                <Text style={[styles.setupBtnText, { color: tokens.ctaFg }]}>
                  Set Default Home
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => router.push('/onboarding')}
              style={[styles.setupBtn, { borderColor: tokens.border }]}
            >
              <Text style={[styles.setupBtnText, { color: tokens.textSecondary }]}>
                Open Required Settings →
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.favorites}>
        <View style={styles.favHeader}>
          <Text style={[styles.favHeaderLabel, { color: tokens.textDisabled }]}>FAVORITES</Text>
          <View style={styles.favHeaderActions}>
            {favorites.length > 0 ? (
              <Pressable onPress={() => setEditingFavs((v) => !v)} hitSlop={8}>
                <Text style={[styles.favActionLink, { color: editingFavs ? tokens.amber : tokens.textSecondary }]}>
                  {editingFavs ? 'Done' : 'Edit'}
                </Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => router.push('/hub/favorites')} hitSlop={8}>
              <Text style={[styles.favActionLink, { color: tokens.textSecondary }]}>
                Customize
              </Text>
            </Pressable>
          </View>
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
          favorites.map((item, idx) => (
            <View key={item.packageName} style={styles.favRow}>
              <Pressable
                style={styles.favLabelBtn}
                onPress={() => void handleLaunchFavorite(item.packageName, item.label)}
                onLongPress={() => setEditingFavs(true)}
              >
                <Text style={[styles.favLabel, { color: tokens.textPrimary }]}>{item.label}</Text>
              </Pressable>

              {editingFavs ? (
                <View style={styles.inlineControls}>
                  <Pressable
                    disabled={idx === 0}
                    onPress={() => void moveFavorite(item.packageName, 'up')}
                    style={[styles.miniBtn, { borderColor: tokens.border, opacity: idx === 0 ? 0.35 : 1 }]}
                  >
                    <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT, fontSize: 12 }}>↑</Text>
                  </Pressable>
                  <Pressable
                    disabled={idx === favorites.length - 1}
                    onPress={() => void moveFavorite(item.packageName, 'down')}
                    style={[
                      styles.miniBtn,
                      { borderColor: tokens.border, opacity: idx === favorites.length - 1 ? 0.35 : 1 },
                    ]}
                  >
                    <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT, fontSize: 12 }}>↓</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void removeFavorite(item.packageName)}
                    style={[styles.miniBtn, { borderColor: tokens.critical }]}
                  >
                    <Text style={{ color: tokens.critical, fontFamily: MONO_FONT, fontSize: 12 }}>✕</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ))
        )}

        {statusMessage ? (
          <Text style={[styles.statusNote, { color: tokens.amber }]}>{statusMessage}</Text>
        ) : null}
      </View>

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
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { marginTop: 14 },
  dateText: { fontSize: 13, marginTop: 6 },
  metricBlock: { marginTop: 18, paddingTop: 14, borderTopWidth: 1 },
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
  setupText: { fontSize: 12, fontWeight: '500' },
  setupActions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  setupBtn: { borderWidth: 1, paddingVertical: 8, paddingHorizontal: 11 },
  setupBtnText: { fontFamily: MONO_FONT, fontSize: 10.5 },
  favorites: { flex: 1, justifyContent: 'flex-end', paddingBottom: 14 },
  favHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  favHeaderLabel: { fontFamily: MONO_FONT, fontSize: 10, letterSpacing: 0.8 },
  favHeaderActions: { flexDirection: 'row', gap: 14 },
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
    minHeight: 50,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  favLabelBtn: { flex: 1, justifyContent: 'center', paddingVertical: 8 },
  favLabel: { fontSize: 21, fontWeight: '400', letterSpacing: -0.2 },
  inlineControls: { flexDirection: 'row', gap: 6 },
  miniBtn: {
    borderWidth: 1,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
