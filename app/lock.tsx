import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { HairlineProgressBar } from '../src/components/HairlineProgressBar';
import { MonospaceTimer } from '../src/components/MonospaceTimer';
import { ScreenContainer } from '../src/components/ScreenContainer';
import {
  formatDurationShort,
  formatMMSS,
  getCooldownRemainingSeconds,
  getGuardQuotaState,
  getNextDayResetMs,
  validateDeepLinkParams,
} from '../src/engine';
import { useGuardStore } from '../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../src/theme/tokens';

export default function LockScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ pkg?: string; reason?: string }>();
  const validated = validateDeepLinkParams('lock', params);

  const config = useGuardStore((s) => s.config);
  const runtime = useGuardStore((s) => s.runtime);
  const getNowMonoMs = useGuardStore((s) => s.getNowMonoMs);
  const tokens = getThemeTokens(config.theme);

  const [nowMono, setNowMono] = useState(() => getNowMonoMs());

  useEffect(() => {
    const id = setInterval(() => setNowMono(getNowMonoMs()), 1000);
    return () => clearInterval(id);
  }, [getNowMonoMs]);

  const quotaState = getGuardQuotaState(runtime, config, nowMono);
  const cooldownLeft = getCooldownRemainingSeconds(runtime, nowMono);
  const isCooldown = cooldownLeft > 0;
  const isExhausted =
    !isCooldown &&
    (quotaState === 'DAILY_EXHAUSTED' || validated?.reason === 'exhausted');
  const pkg = validated?.pkg ?? runtime.lastHardClosePackage ?? 'com.instagram.android';

  if (isCooldown) {
    const elapsedPct = ((config.cooldownSeconds - cooldownLeft) / config.cooldownSeconds) * 100;
    return (
      <ScreenContainer tokens={tokens} style={styles.center}>
        <Text style={[styles.badge, { color: tokens.textSecondary, borderColor: tokens.border }]}>
          MANDATORY COOLDOWN
        </Text>
        <MonospaceTimer value={formatMMSS(cooldownLeft)} color={tokens.textPrimary} size={54} />
        <Text style={[styles.sub, { color: tokens.textSecondary }]}>
          Hard close triggered · 0s grace.{'\n'}All guarded social apps share this cooldown.
        </Text>
        <View style={styles.barWrap}>
          <HairlineProgressBar percent={elapsedPct} color={tokens.textPrimary} tokens={tokens} />
        </View>
        <View style={styles.actions}>
          <Pressable
            style={[styles.primaryBtn, { backgroundColor: tokens.ctaBg }]}
            onPress={() => router.replace('/')}
          >
            <Text style={[styles.primaryText, { color: tokens.ctaFg }]}>Return Home</Text>
          </Pressable>
          <Pressable
            style={[styles.secondaryBtn, { borderColor: tokens.border, backgroundColor: tokens.elevated }]}
            onPress={() => router.push('/hub/exceptions')}
          >
            <Text style={[styles.secondaryText, { color: tokens.textPrimary }]}>
              Emergency Exception (72h)
            </Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  if (isExhausted) {
    const resetMs = getNextDayResetMs(Date.now(), config.dayResetHour);
    const resetSec = Math.max(0, Math.floor((resetMs - Date.now()) / 1000));
    return (
      <ScreenContainer tokens={tokens} style={styles.center}>
        <Text style={[styles.badge, { color: tokens.critical, borderColor: tokens.critical }]}>
          DAILY EXHAUSTED
        </Text>
        <MonospaceTimer value={`0${config.dayResetHour}:00 AM`} color={tokens.textPrimary} size={38} />
        <Text style={[styles.sub, { color: tokens.textSecondary }]}>
          Base quota + {config.maxOvertimeBursts}/{config.maxOvertimeBursts} overtime bursts used.{'\n'}
          Resets in {formatDurationShort(resetSec)}.
        </Text>
        <View style={styles.actions}>
          <Pressable
            style={[styles.primaryBtn, { backgroundColor: tokens.ctaBg }]}
            onPress={() => router.replace('/')}
          >
            <Text style={[styles.primaryText, { color: tokens.ctaFg }]}>Return Home</Text>
          </Pressable>
          <Pressable
            style={[styles.secondaryBtn, { borderColor: tokens.border, backgroundColor: tokens.elevated }]}
            onPress={() => router.push('/hub/exceptions')}
          >
            <Text style={[styles.secondaryText, { color: tokens.textPrimary }]}>
              Check 72h Exceptions
            </Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  const burstsLeft = config.overtimeUncapped
    ? 'Unlimited'
    : `${Math.max(0, config.maxOvertimeBursts - runtime.overtimeBurstsUsedToday)} of ${config.maxOvertimeBursts}`;

  return (
    <ScreenContainer tokens={tokens} style={styles.center}>
      <Text style={[styles.badge, { color: tokens.textSecondary, borderColor: tokens.border }]}>
        COOLDOWN COMPLETE
      </Text>
      <Text style={[styles.title, { color: tokens.textPrimary }]}>+3m Overtime Ready</Text>
      <Text style={[styles.subMono, { color: tokens.textSecondary }]}>
        {burstsLeft} bursts left today
      </Text>
      <View style={[styles.infoBox, { borderColor: tokens.border, backgroundColor: tokens.elevated }]}>
        <Text style={[styles.infoText, { color: tokens.textSecondary }]}>
          {config.overtimeGateSeconds}s gate → {config.overtimeBurstSeconds}s session → immediate
          auto-close → fresh {Math.round(config.cooldownSeconds / 60)}m lock.
        </Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          style={[styles.primaryBtn, { backgroundColor: tokens.ctaBg }]}
          onPress={() =>
            router.replace({
              pathname: '/gate',
              params: { pkg, mode: 'overtime' },
            })
          }
        >
          <Text style={[styles.primaryText, { color: tokens.ctaFg }]}>
            Request +3m Micro-Burst
          </Text>
        </Pressable>
        <Pressable style={styles.linkBtn} onPress={() => router.replace('/')}>
          <Text style={{ color: tokens.textSecondary, fontSize: 12 }}>
            Stay off & Return Home
          </Text>
        </Pressable>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  center: { justifyContent: 'center', alignItems: 'center', gap: 14 },
  badge: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    letterSpacing: 0.8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  title: { fontSize: 22, fontWeight: '500' },
  sub: { fontSize: 13, lineHeight: 20, textAlign: 'center', maxWidth: 280 },
  subMono: { fontFamily: MONO_FONT, fontSize: 12 },
  barWrap: { width: '80%', marginTop: 4 },
  infoBox: { width: '100%', borderWidth: 1, padding: 12, marginTop: 6 },
  infoText: { fontSize: 12, lineHeight: 18 },
  actions: { width: '100%', marginTop: 14, gap: 10 },
  primaryBtn: { paddingVertical: 14, alignItems: 'center', width: '100%' },
  primaryText: { fontSize: 14, fontWeight: '500' },
  secondaryBtn: { paddingVertical: 13, borderWidth: 1, alignItems: 'center', width: '100%' },
  secondaryText: { fontSize: 13, fontWeight: '500' },
  linkBtn: { paddingVertical: 10, alignItems: 'center' },
});
