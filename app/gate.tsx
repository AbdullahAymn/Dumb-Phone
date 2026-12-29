import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { MonospaceTimer } from '../src/components/MonospaceTimer';
import { ScreenContainer } from '../src/components/ScreenContainer';
import {
  formatMMSS,
  getOvertimeGateDelaySeconds,
  validateDeepLinkParams,
  type IntentReason,
} from '../src/engine';
import { DumbPhoneService } from '../src/native/DumbPhoneService';
import { useGuardStore } from '../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../src/theme/tokens';

const INTENTS: Array<{ id: IntentReason; label: string }> = [
  { id: 'message', label: 'Specific message' },
  { id: 'work', label: 'Work / task' },
  { id: 'boredom', label: 'Boredom / habit' },
];

export default function MindfulGateScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ pkg?: string; mode?: string }>();
  const validated = validateDeepLinkParams('gate', params);

  const config = useGuardStore((s) => s.config);
  const runtime = useGuardStore((s) => s.runtime);
  const installedApps = useGuardStore((s) => s.installedApps);
  const startSessionFromGate = useGuardStore((s) => s.startSessionFromGate);
  const refreshDeviceState = useGuardStore((s) => s.refreshDeviceState);
  const getDisplayLabel = useGuardStore((s) => s.getDisplayLabel);

  useEffect(() => {
    void refreshDeviceState();
  }, [refreshDeviceState]);

  const tokens = getThemeTokens(config.theme);
  const mode = validated?.mode ?? 'base';
  const pkg = validated?.pkg ?? '';
  const initialSeconds =
    mode === 'overtime'
      ? getOvertimeGateDelaySeconds(runtime, config)
      : config.baseGateSeconds;

  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);
  const [intent, setIntent] = useState<IntentReason>('message');
  const scaleAnim = useRef(new Animated.Value(0.88)).current;
  const bypassedRef = useRef(false);
  const appInfo = installedApps.find((a) => a.packageName === pkg);
  const isValid = Boolean(validated);
  const isGuardedPkg = Boolean(pkg && config.guardedPackages.includes(pkg));

  useEffect(() => {
    if (!isValid || !pkg || isGuardedPkg || bypassedRef.current) return;
    bypassedRef.current = true;
    router.replace('/');
    void DumbPhoneService.launchApp(pkg, appInfo?.profileTag);
  }, [isValid, pkg, isGuardedPkg, appInfo?.profileTag, router]);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scaleAnim, {
          toValue: 1.06,
          duration: 2000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(scaleAnim, {
          toValue: 0.88,
          duration: 2000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [scaleAnim]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const t = setTimeout(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [secondsLeft]);

  if (!validated) {
    return (
      <ScreenContainer tokens={tokens} style={styles.center}>
        <Text style={[styles.title, { color: tokens.textPrimary }]}>Invalid launch target</Text>
        <Pressable
          style={[styles.primaryBtn, { backgroundColor: tokens.ctaBg }]}
          onPress={() => router.replace('/')}
        >
          <Text style={[styles.primaryText, { color: tokens.ctaFg }]}>Return Home</Text>
        </Pressable>
      </ScreenContainer>
    );
  }

  const label = getDisplayLabel(pkg, appInfo?.label ?? pkg.split('.').pop() ?? pkg);
  const ready = secondsLeft === 0;
  const isBored = intent === 'boredom';

  const handleEnter = async (bypassBoredom: boolean) => {
    if (!config.guardedPackages.includes(pkg)) {
      router.replace('/');
      await DumbPhoneService.launchApp(pkg, appInfo?.profileTag);
      return;
    }
    if (!ready) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const res = await startSessionFromGate(pkg, mode, intent, bypassBoredom);
    if (res.opened) {
      router.replace('/');
      await DumbPhoneService.launchApp(pkg, appInfo?.profileTag);
    } else if (res.reason === 'COOLDOWN_ACTIVE') {
      router.replace({ pathname: '/lock', params: { pkg, reason: 'cooldown' } });
    }
  };

  return (
    <ScreenContainer tokens={tokens} style={styles.center}>
      <Text style={[styles.badge, { color: tokens.textSecondary, borderColor: tokens.border }]}>
        {mode === 'overtime'
          ? `OVERTIME GATE · ${initialSeconds}S`
          : `MINDFUL GATE · ${initialSeconds}S`}
      </Text>
      <Text style={[styles.title, { color: tokens.textPrimary }]}>{label}</Text>
      <Text style={[styles.subtitle, { color: tokens.textSecondary }]}>
        {mode === 'overtime'
          ? `Burst #${runtime.overtimeBurstsUsedToday + 1} · +3:00 then 20:00 mandatory lock`
          : `Shared pool · ${formatMMSS(runtime.baseQuotaRemainingSeconds)} remaining today`}
      </Text>

      <Animated.View
        style={[
          styles.ring,
          { borderColor: tokens.textPrimary, transform: [{ scale: scaleAnim }] },
        ]}
      >
        <MonospaceTimer value={ready ? 'OK' : `${secondsLeft}s`} color={tokens.textPrimary} size={36} />
      </Animated.View>

      <View style={styles.intentList}>
        {INTENTS.map((item) => {
          const selected = intent === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => setIntent(item.id)}
              style={[
                styles.intentRow,
                {
                  borderColor: selected ? tokens.textPrimary : tokens.border,
                  backgroundColor: selected ? tokens.elevated : 'transparent',
                },
              ]}
            >
              <Text
                style={{
                  color: selected ? tokens.textPrimary : tokens.textSecondary,
                  fontSize: 13,
                }}
              >
                {item.label}
              </Text>
              <Text
                style={{
                  color: selected ? tokens.textPrimary : tokens.textDisabled,
                  fontFamily: MONO_FONT,
                }}
              >
                {selected ? '●' : '○'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.actions}>
        {isBored ? (
          <>
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: tokens.ctaBg }]}
              onPress={() => router.replace('/')}
            >
              <Text style={[styles.primaryText, { color: tokens.ctaFg }]}>
                Close & Return Home
              </Text>
            </Pressable>
            <Pressable
              style={styles.linkBtn}
              disabled={!ready}
              onPress={() => void handleEnter(true)}
            >
              <Text style={{ color: ready ? tokens.textSecondary : tokens.textDisabled, fontSize: 12 }}>
                {ready ? 'Enter anyway →' : `Wait ${secondsLeft}s to continue`}
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable
              style={[
                styles.primaryBtn,
                {
                  backgroundColor: ready ? tokens.ctaBg : tokens.elevated,
                  borderColor: ready ? tokens.ctaBg : tokens.border,
                  borderWidth: 1,
                },
              ]}
              disabled={!ready}
              onPress={() => void handleEnter(false)}
            >
              <Text
                style={[
                  styles.primaryText,
                  { color: ready ? tokens.ctaFg : tokens.textDisabled },
                ]}
              >
                {ready ? `Enter ${label}` : `Breathe (${secondsLeft}s)`}
              </Text>
            </Pressable>
            <Pressable style={styles.linkBtn} onPress={() => router.replace('/')}>
              <Text style={{ color: tokens.textSecondary, fontSize: 12 }}>
                Close & Return Home
              </Text>
            </Pressable>
          </>
        )}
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
  subtitle: { fontFamily: MONO_FONT, fontSize: 11, textAlign: 'center' },
  ring: {
    width: 128,
    height: 128,
    borderRadius: 64,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 14,
  },
  intentList: { width: '100%', gap: 8 },
  intentRow: {
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  actions: { width: '100%', marginTop: 12, gap: 8 },
  primaryBtn: { paddingVertical: 14, alignItems: 'center', width: '100%' },
  primaryText: { fontSize: 14, fontWeight: '500' },
  linkBtn: { paddingVertical: 10, alignItems: 'center' },
});
