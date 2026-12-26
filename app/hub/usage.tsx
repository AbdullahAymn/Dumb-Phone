import { useRouter } from 'expo-router';
import React, { useEffect, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { HairlineProgressBar } from '../../src/components/HairlineProgressBar';
import { ScreenContainer } from '../../src/components/ScreenContainer';
import {
  formatDurationShort,
  formatMMSS,
  getCooldownRemainingSeconds,
  isVacationActiveNow,
} from '../../src/engine';
import { useGuardStore } from '../../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../../src/theme/tokens';

function formatUsageTime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }
  return formatDurationShort(seconds);
}

export default function UsageDetailsScreen() {
  const router = useRouter();
  const config = useGuardStore((s) => s.config);
  const runtime = useGuardStore((s) => s.runtime);
  const appUsageToday = useGuardStore((s) => s.appUsageToday);
  const screenTimeMinutes = useGuardStore((s) => s.screenTimeMinutes);
  const upcomingVacation = useGuardStore((s) => s.upcomingVacation);
  const refreshDeviceState = useGuardStore((s) => s.refreshDeviceState);
  const getNowMonoMs = useGuardStore((s) => s.getNowMonoMs);
  const tokens = getThemeTokens(config.theme);

  useEffect(() => {
    void refreshDeviceState();
  }, [refreshDeviceState]);

  const guardedSet = useMemo(() => new Set(config.guardedPackages), [config.guardedPackages]);

  const socialAppsUsed = useMemo(
    () => appUsageToday.filter((a) => guardedSet.has(a.packageName)),
    [appUsageToday, guardedSet]
  );

  const totalSocialSecondsFromOS = socialAppsUsed.reduce((sum, a) => sum + a.usedSeconds, 0);
  const totalSecondsAll = appUsageToday.reduce((sum, a) => sum + a.usedSeconds, 0) || screenTimeMinutes * 60;
  const otherSeconds = Math.max(0, totalSecondsAll - totalSocialSecondsFromOS);

  const quotaUsedSeconds = Math.max(0, config.baseQuotaSeconds - runtime.baseQuotaRemainingSeconds);
  const quotaLeftSeconds = runtime.baseQuotaRemainingSeconds;
  const quotaPct =
    config.baseQuotaSeconds > 0 ? (quotaUsedSeconds / config.baseQuotaSeconds) * 100 : 0;

  const dailyGoalSeconds = config.dailyScreenWarningMinutes * 60;
  const dailyLeftSeconds = Math.max(0, dailyGoalSeconds - totalSecondsAll);
  const dailyPct = dailyGoalSeconds > 0 ? (totalSecondsAll / dailyGoalSeconds) * 100 : 0;
  const dailyBarColor =
    dailyPct >= 100 ? tokens.critical : dailyPct >= 80 ? tokens.amber : tokens.textPrimary;

  const cooldownLeft = getCooldownRemainingSeconds(runtime, getNowMonoMs());
  const vacationActive = isVacationActiveNow(upcomingVacation, Date.now());
  const burstsLeft = config.overtimeUncapped
    ? 'Unlimited'
    : `${Math.max(0, config.maxOvertimeBursts - runtime.overtimeBurstsUsedToday)} / ${config.maxOvertimeBursts}`;

  return (
    <ScreenContainer tokens={tokens}>
      <View style={styles.topRow}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Text style={[styles.back, { color: tokens.textSecondary }]}>← Back</Text>
        </Pressable>
        <Pressable onPress={() => void refreshDeviceState()} hitSlop={10}>
          <Text style={[styles.refresh, { color: tokens.textSecondary }]}>Refresh ↻</Text>
        </Pressable>
      </View>

      <Text style={[styles.title, { color: tokens.textPrimary }]}>Usage & Social Quota</Text>
      <Text style={[styles.sub, { color: tokens.textSecondary }]}>
        Tracked locally since 04:00 AM reset.
      </Text>

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Social Media Pool Card */}
        <View style={[styles.card, { borderColor: tokens.border, backgroundColor: tokens.elevated }]}>
          <Text style={[styles.cardHead, { color: tokens.textSecondary }]}>
            SOCIAL MEDIA QUOTA
          </Text>
          <View style={styles.splitRow}>
            <View style={styles.statCol}>
              <Text style={[styles.statK, { color: tokens.textDisabled }]}>USED (POOL)</Text>
              <Text style={[styles.statV, { color: tokens.textPrimary }]}>
                {formatMMSS(quotaUsedSeconds)}
              </Text>
            </View>
            <View style={styles.statCol}>
              <Text style={[styles.statK, { color: tokens.textDisabled }]}>STILL LEFT</Text>
              <Text
                style={[
                  styles.statV,
                  { color: quotaLeftSeconds === 0 ? tokens.critical : tokens.textPrimary },
                ]}
              >
                {formatMMSS(quotaLeftSeconds)}
              </Text>
            </View>
            <View style={styles.statCol}>
              <Text style={[styles.statK, { color: tokens.textDisabled }]}>+3M BURSTS</Text>
              <Text style={[styles.statV, { color: tokens.textPrimary }]}>{burstsLeft}</Text>
            </View>
          </View>
          <View style={styles.barWrap}>
            <HairlineProgressBar
              percent={quotaPct}
              color={quotaPct >= 100 ? tokens.critical : quotaPct >= 80 ? tokens.amber : tokens.textPrimary}
              tokens={tokens}
            />
          </View>
          <Text style={[styles.note, { color: cooldownLeft > 0 ? tokens.amber : tokens.textSecondary }]}>
            {vacationActive
              ? 'Scheduled Break active — social limits paused.'
              : cooldownLeft > 0
                ? `Cooldown active: ${formatMMSS(cooldownLeft)} remaining`
                : `OS-tracked social today: ${formatUsageTime(totalSocialSecondsFromOS)}`}
          </Text>

          {socialAppsUsed.length > 0 ? (
            <View style={[styles.subList, { borderTopColor: tokens.border }]}>
              {socialAppsUsed.map((app) => (
                <View key={app.packageName} style={styles.miniRow}>
                  <Text style={[styles.miniName, { color: tokens.textPrimary }]}>{app.label}</Text>
                  <Text style={[styles.miniTime, { color: tokens.amber }]}>
                    {formatUsageTime(app.usedSeconds)}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={[styles.note, { color: tokens.textDisabled }]}>
              No guarded social app usage recorded yet today.
            </Text>
          )}
        </View>

        {/* Total Screen Time Card */}
        <View style={[styles.card, { borderColor: tokens.border }]}>
          <Text style={[styles.cardHead, { color: tokens.textSecondary }]}>
            TOTAL PHONE SCREEN TIME
          </Text>
          <View style={styles.splitRow}>
            <View style={styles.statCol}>
              <Text style={[styles.statK, { color: tokens.textDisabled }]}>USED TODAY</Text>
              <Text style={[styles.statV, { color: dailyBarColor }]}>
                {formatDurationShort(totalSecondsAll)}
              </Text>
            </View>
            <View style={styles.statCol}>
              <Text style={[styles.statK, { color: tokens.textDisabled }]}>LEFT TO LIMIT</Text>
              <Text style={[styles.statV, { color: tokens.textPrimary }]}>
                {formatDurationShort(dailyLeftSeconds)}
              </Text>
            </View>
            <View style={styles.statCol}>
              <Text style={[styles.statK, { color: tokens.textDisabled }]}>OTHER APPS</Text>
              <Text style={[styles.statV, { color: tokens.textPrimary }]}>
                {formatDurationShort(otherSeconds)}
              </Text>
            </View>
          </View>
          <View style={styles.barWrap}>
            <HairlineProgressBar percent={dailyPct} color={dailyBarColor} tokens={tokens} />
          </View>
        </View>

        {/* All Apps Breakdown */}
        <Text style={[styles.listHead, { color: tokens.textSecondary }]}>
          ALL APPS USED TODAY ({appUsageToday.length})
        </Text>

        {appUsageToday.length === 0 ? (
          <View style={[styles.card, { borderColor: tokens.border }]}>
            <Text style={{ color: tokens.textSecondary, fontSize: 12.5 }}>
              No usage recorded yet. Make sure Usage Access is enabled in Setup & Disclosures.
            </Text>
          </View>
        ) : (
          appUsageToday.map((app) => {
            const isSocial = guardedSet.has(app.packageName);
            const sharePct = totalSecondsAll > 0 ? (app.usedSeconds / totalSecondsAll) * 100 : 0;
            return (
              <View key={app.packageName} style={[styles.appRow, { borderBottomColor: tokens.border }]}>
                <View style={styles.appTop}>
                  <Text style={[styles.appName, { color: tokens.textPrimary }]}>
                    {app.label}
                    {isSocial ? (
                      <Text style={{ color: tokens.amber, fontFamily: MONO_FONT, fontSize: 10 }}>
                        {' '}
                        [SOCIAL]
                      </Text>
                    ) : null}
                  </Text>
                  <Text style={[styles.appTime, { color: isSocial ? tokens.amber : tokens.textSecondary }]}>
                    {formatUsageTime(app.usedSeconds)}
                  </Text>
                </View>
                <View style={{ marginTop: 6 }}>
                  <HairlineProgressBar
                    percent={sharePct}
                    color={isSocial ? tokens.amber : tokens.textSecondary}
                    tokens={tokens}
                  />
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  back: { fontSize: 13 },
  refresh: { fontFamily: MONO_FONT, fontSize: 11 },
  title: { fontSize: 22, fontWeight: '500' },
  sub: { fontFamily: MONO_FONT, fontSize: 11, marginTop: 4, marginBottom: 14 },
  card: { borderWidth: 1, padding: 14, marginBottom: 12, gap: 8 },
  cardHead: { fontFamily: MONO_FONT, fontSize: 10, letterSpacing: 0.7 },
  splitRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  statCol: { flex: 1 },
  statK: { fontFamily: MONO_FONT, fontSize: 9.5, letterSpacing: 0.4 },
  statV: {
    fontFamily: MONO_FONT,
    fontSize: 16,
    fontWeight: '500',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  barWrap: { marginTop: 2 },
  note: { fontFamily: MONO_FONT, fontSize: 11 },
  subList: { borderTopWidth: 1, paddingTop: 8, marginTop: 4, gap: 6 },
  miniRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  miniName: { fontSize: 13 },
  miniTime: { fontFamily: MONO_FONT, fontSize: 11.5 },
  listHead: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    letterSpacing: 0.7,
    marginTop: 6,
    marginBottom: 8,
  },
  appRow: { borderBottomWidth: 1, paddingVertical: 11 },
  appTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  appName: { fontSize: 14.5, flex: 1 },
  appTime: { fontFamily: MONO_FONT, fontSize: 12 },
});
