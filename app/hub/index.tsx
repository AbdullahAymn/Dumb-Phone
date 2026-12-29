import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScreenContainer } from '../../src/components/ScreenContainer';
import { formatMMSS, isVacationActiveNow } from '../../src/engine';
import { useGuardStore } from '../../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../../src/theme/tokens';

export default function GuardHubScreen() {
  const router = useRouter();
  const config = useGuardStore((s) => s.config);
  const permissions = useGuardStore((s) => s.permissions);
  const runtime = useGuardStore((s) => s.runtime);
  const digest = useGuardStore((s) => s.digest);
  const pendingRelaxations = useGuardStore((s) => s.pendingRelaxations);
  const upcomingVacation = useGuardStore((s) => s.upcomingVacation);
  const tokens = getThemeTokens(config.theme);

  const bankingConflict = Boolean(
    permissions.accessibilityEnabled || permissions.developerOptionsEnabled
  );
  const vacationActive = isVacationActiveNow(upcomingVacation, Date.now());
  const rows: Array<{ title: string; meta: string; route: string }> = [
    {
      title: 'InstaPay & Banking Compatibility',
      meta: bankingConflict ? 'FIX NEEDED ⚠' : 'SAFE ✓',
      route: '/hub/banking',
    },
    {
      title: 'Usage & Social Media Details',
      meta: 'used vs left',
      route: '/hub/usage',
    },
    {
      title: 'Customize Home Screen Favorites',
      meta: `${config.favoritePackages.length} pinned`,
      route: '/hub/favorites',
    },
    {
      title: 'Emergency Exceptions (72h)',
      meta: '15m single-app pass',
      route: '/hub/exceptions',
    },
    {
      title: 'Scheduled Break / Vacation',
      meta: vacationActive
        ? 'active now'
        : upcomingVacation && !upcomingVacation.cancelled
          ? `${upcomingVacation.durationHours}h booked`
          : '48h+ · max 7d',
      route: '/hub/vacation',
    },
    {
      title: 'Silent Notification Digest',
      meta: `shield ${config.notificationShieldEnabled ? 'ON' : 'OFF'} · ${digest.length} silenced`,
      route: '/hub/digest',
    },
    {
      title: 'Guarded, Hidden & Renamed Apps',
      meta: `${config.guardedPackages.length} guarded`,
      route: '/hub/apps',
    },
    {
      title: 'Rules & 24h Commitment Lock',
      meta: pendingRelaxations.length > 0 ? `${pendingRelaxations.length} pending` : 'active',
      route: '/hub/settings',
    },
    {
      title: 'Permissions & Safety Setup',
      meta: 'disclosures',
      route: '/onboarding',
    },
  ];

  return (
    <ScreenContainer tokens={tokens}>
      <Pressable onPress={() => router.back()} hitSlop={10}>
        <Text style={[styles.back, { color: tokens.textSecondary }]}>← Home</Text>
      </Pressable>
      <Text style={[styles.title, { color: tokens.textPrimary }]}>Guard Hub</Text>
      <Text style={[styles.sub, { color: tokens.textSecondary }]}>
        Daily shared pool: {formatMMSS(runtime.baseQuotaRemainingSeconds)} /{' '}
        {formatMMSS(config.baseQuotaSeconds)} · Bursts used: {runtime.overtimeBurstsUsedToday}
        {config.overtimeUncapped ? ' (uncapped)' : ` / ${config.maxOvertimeBursts}`}
      </Text>

      <ScrollView style={styles.list}>
        {rows.map((row) => (
          <Pressable
            key={row.route}
            style={[styles.row, { borderBottomColor: tokens.border }]}
            onPress={() => router.push(row.route as never)}
          >
            <Text style={[styles.rowTitle, { color: tokens.textPrimary }]}>{row.title}</Text>
            <Text style={[styles.rowMeta, { color: tokens.textSecondary }]}>{row.meta} →</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={[styles.note, { borderColor: tokens.border, backgroundColor: tokens.elevated }]}>
        <Text style={[styles.noteText, { color: tokens.textSecondary }]}>
          Phone-Safety: Phone, Emergency, Settings, and OTP notifications are permanently protected.
        </Text>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  back: { fontSize: 13, marginBottom: 14 },
  title: { fontSize: 24, fontWeight: '500' },
  sub: { fontFamily: MONO_FONT, fontSize: 11, marginTop: 6, marginBottom: 18 },
  list: { flex: 1 },
  row: {
    paddingVertical: 16,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  rowTitle: { fontSize: 15, flex: 1 },
  rowMeta: { fontFamily: MONO_FONT, fontSize: 11 },
  note: { borderWidth: 1, padding: 12, marginTop: 12 },
  noteText: { fontSize: 11.5, lineHeight: 16 },
});
