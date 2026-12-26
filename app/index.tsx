import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { HairlineProgressBar } from '../src/components/HairlineProgressBar';
import { MonospaceTimer } from '../src/components/MonospaceTimer';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { formatDurationShort, isVacationActiveNow } from '../src/engine';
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

  const config = useGuardStore((s) => s.config);
  const runtime = useGuardStore((s) => s.runtime);
  const installedApps = useGuardStore((s) => s.installedApps);
  const permissions = useGuardStore((s) => s.permissions);
  const screenTimeMinutes = useGuardStore((s) => s.screenTimeMinutes);
  const batteryLevel = useGuardStore((s) => s.batteryLevel);
  const upcomingVacation = useGuardStore((s) => s.upcomingVacation);
  const clockTamperSuspected = useGuardStore((s) => s.clockTamperSuspected);
  const refreshDeviceState = useGuardStore((s) => s.refreshDeviceState);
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
  const poolMinutes = Math.floor(runtime.baseQuotaRemainingSeconds / 60);

  const handleLaunchFavorite = async (pkg: string, label: string) => {
    if (isExceeded && config.pauseOnDailyLimitExceeded) {
      setStatusMessage(`Daily limit exceeded — 5s pause active on non-essential apps`);
      router.push({ pathname: '/gate', params: { pkg, mode: 'base' } });
      return;
    }
    const ok = await DumbPhoneService.launchApp(pkg);
    if (!ok) {
      setStatusMessage(`Unable to launch ${label}`);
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

      <View style={[styles.metricBlock, { borderTopColor: tokens.border }]}>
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
        <Text style={[styles.captionMono, { color: tokens.textSecondary }]}>
          {isExceeded
            ? `Daily limit exceeded by +${overMinutes}m`
            : isApproaching
              ? `${leftMinutes}m left before daily limit`
              : `${leftMinutes}m left today`}
        </Text>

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

        {vacationActive ? (
          <View
            style={[
              styles.alertBox,
              { borderColor: tokens.textPrimary, backgroundColor: tokens.elevated },
            ]}
          >
            <Text style={[styles.alertText, { color: tokens.textPrimary }]}>
              Scheduled Break Active — social guard paused until window ends.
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
      </View>

      <View style={styles.favorites}>
        {favorites.map((item) => (
          <Pressable
            key={item.packageName}
            style={styles.favRow}
            onPress={() => void handleLaunchFavorite(item.packageName, item.label)}
          >
            <Text style={[styles.favLabel, { color: tokens.textPrimary }]}>{item.label}</Text>
          </Pressable>
        ))}
        {statusMessage ? (
          <Text style={[styles.statusNote, { color: tokens.textSecondary }]}>{statusMessage}</Text>
        ) : null}
      </View>

      <View style={[styles.footer, { borderTopColor: tokens.border }]}>
        <Pressable onPress={() => router.push('/drawer')} hitSlop={10}>
          <Text style={[styles.footerLink, { color: tokens.textSecondary }]}>↑ All Apps</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/hub')} hitSlop={10}>
          <Text style={[styles.footerLinkMono, { color: tokens.textSecondary }]}>
            {vacationActive ? 'Break Active →' : `Guard · ${poolMinutes}m →`}
          </Text>
        </Pressable>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { marginTop: 18 },
  dateText: { fontSize: 13, marginTop: 6 },
  metricBlock: { marginTop: 22, paddingTop: 16, borderTopWidth: 1 },
  metricRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  metricLabel: { fontSize: 13 },
  metricValue: { fontFamily: MONO_FONT, fontSize: 13, fontVariant: ['tabular-nums'] },
  barWrap: { marginTop: 8 },
  captionMono: { fontFamily: MONO_FONT, fontSize: 11, marginTop: 7 },
  alertBox: { marginTop: 12, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1 },
  alertText: { fontSize: 12, lineHeight: 17 },
  setupBox: { marginTop: 12, padding: 11, borderWidth: 1, gap: 8 },
  setupText: { fontSize: 12, fontWeight: '500' },
  setupActions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  setupBtn: { borderWidth: 1, paddingVertical: 8, paddingHorizontal: 11 },
  setupBtnText: { fontFamily: MONO_FONT, fontSize: 10.5 },
  favorites: { flex: 1, justifyContent: 'flex-end', paddingBottom: 16 },
  favRow: { minHeight: 52, justifyContent: 'center' },
  favLabel: { fontSize: 22, fontWeight: '400', letterSpacing: -0.2 },
  statusNote: { fontSize: 11, marginTop: 8 },
  footer: {
    borderTopWidth: 1,
    paddingTop: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footerLink: { fontSize: 13, paddingVertical: 4 },
  footerLinkMono: { fontFamily: MONO_FONT, fontSize: 12, paddingVertical: 4 },
});
