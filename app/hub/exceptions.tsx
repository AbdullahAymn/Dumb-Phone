import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { HairlineProgressBar } from '../../src/components/HairlineProgressBar';
import { ScreenContainer } from '../../src/components/ScreenContainer';
import {
  formatDurationShort,
  formatMMSS,
  getExceptionLockoutRemainingSeconds,
  isExceptionActiveForPackage,
} from '../../src/engine';
import { DumbPhoneService } from '../../src/native/DumbPhoneService';
import { useGuardStore } from '../../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../../src/theme/tokens';

export default function ExceptionsScreen() {
  const router = useRouter();
  const [confirmPkg, setConfirmPkg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const config = useGuardStore((s) => s.config);
  const exceptions = useGuardStore((s) => s.exceptions);
  const installedApps = useGuardStore((s) => s.installedApps);
  const requestEmergencyException = useGuardStore((s) => s.requestEmergencyException);
  const getDisplayLabel = useGuardStore((s) => s.getDisplayLabel);
  const getNowMonoMs = useGuardStore((s) => s.getNowMonoMs);
  const tokens = getThemeTokens(config.theme);

  const [nowMono, setNowMono] = useState(() => getNowMonoMs());

  useEffect(() => {
    const id = setInterval(() => setNowMono(getNowMonoMs()), 1000);
    return () => clearInterval(id);
  }, [getNowMonoMs]);

  const handleConfirm = async (pkg: string, reason: string) => {
    const res = await requestEmergencyException(pkg, reason, nowMono);
    setConfirmPkg(null);
    if (!res.ok) {
      setFeedback(res.error ?? 'Unable to unlock.');
      return;
    }
    setFeedback(`Unlocked for 15m. 72h per-app lockout started.`);
    await DumbPhoneService.launchApp(pkg);
  };

  return (
    <ScreenContainer tokens={tokens}>
      <Pressable onPress={() => router.back()} hitSlop={10}>
        <Text style={[styles.back, { color: tokens.textSecondary }]}>← Guard Hub</Text>
      </Pressable>
      <Text style={[styles.title, { color: tokens.textPrimary }]}>Emergency Exceptions</Text>
      <Text style={[styles.sub, { color: tokens.textSecondary }]}>
        15m single-app pass · strictly once every 72h per app. Other guarded apps stay locked.
      </Text>

      {feedback ? (
        <Text style={[styles.feedback, { color: tokens.amber }]}>{feedback}</Text>
      ) : null}

      <ScrollView style={styles.list}>
        {config.guardedPackages.map((pkg) => {
          const found = installedApps.find((a) => a.packageName === pkg);
          const label = getDisplayLabel(pkg, found?.label ?? pkg.split('.').pop() ?? pkg);
          const record = exceptions[pkg];
          const isActive = isExceptionActiveForPackage(exceptions, pkg, nowMono);
          const lockRemSec = getExceptionLockoutRemainingSeconds(record, config, nowMono);
          const isLocked = !isActive && lockRemSec > 0;
          const recoveryPct =
            isLocked && config.exceptionLockoutSeconds > 0
              ? ((config.exceptionLockoutSeconds - lockRemSec) / config.exceptionLockoutSeconds) * 100
              : 0;

          if (confirmPkg === pkg) {
            return (
              <View
                key={pkg}
                style={[
                  styles.card,
                  { borderColor: tokens.amber, backgroundColor: tokens.elevated },
                ]}
              >
                <View style={styles.rowBetween}>
                  <Text style={[styles.appName, { color: tokens.textPrimary }]}>
                    Confirm {label}
                  </Text>
                  <Text style={[styles.meta, { color: tokens.amber }]}>15m → 72h lock</Text>
                </View>
                <Text style={[styles.desc, { color: tokens.textSecondary }]}>
                  Pick an urgent reason to unlock only {label}:
                </Text>
                <View style={styles.confirmBtns}>
                  <Pressable
                    style={[styles.btnSm, { backgroundColor: tokens.ctaBg }]}
                    onPress={() => void handleConfirm(pkg, 'Work urgent')}
                  >
                    <Text style={{ color: tokens.ctaFg, fontSize: 12, fontWeight: '500' }}>
                      Work urgent
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.btnSm, { backgroundColor: tokens.ctaBg }]}
                    onPress={() => void handleConfirm(pkg, 'Family emergency')}
                  >
                    <Text style={{ color: tokens.ctaFg, fontSize: 12, fontWeight: '500' }}>
                      Family
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.btnSm, { borderWidth: 1, borderColor: tokens.border }]}
                    onPress={() => setConfirmPkg(null)}
                  >
                    <Text style={{ color: tokens.textSecondary, fontSize: 12 }}>Cancel</Text>
                  </Pressable>
                </View>
              </View>
            );
          }

          return (
            <View key={pkg} style={[styles.card, { borderColor: tokens.border }]}>
              <View style={styles.rowBetween}>
                <View style={styles.appInfo}>
                  <Text style={[styles.appName, { color: tokens.textPrimary }]}>{label}</Text>
                  <Text
                    style={[
                      styles.meta,
                      {
                        color: isActive
                          ? tokens.amber
                          : isLocked
                            ? tokens.textSecondary
                            : tokens.textPrimary,
                      },
                    ]}
                  >
                    {isActive
                      ? `ACTIVE · ${formatMMSS(record?.remainingActiveSeconds ?? 0)} left`
                      : isLocked
                        ? `${formatDurationShort(lockRemSec)} left until eligible`
                        : 'Available'}
                  </Text>
                </View>
                {!isActive && !isLocked ? (
                  <Pressable
                    style={[styles.unlockBtn, { borderColor: tokens.border, backgroundColor: tokens.elevated }]}
                    onPress={() => setConfirmPkg(pkg)}
                  >
                    <Text style={[styles.unlockText, { color: tokens.textPrimary }]}>
                      Unlock 15m
                    </Text>
                  </Pressable>
                ) : (
                  <Text
                    style={[
                      styles.meta,
                      { color: isActive ? tokens.amber : tokens.textDisabled },
                    ]}
                  >
                    {isActive ? 'ACTIVE' : 'LOCKED'}
                  </Text>
                )}
              </View>
              {isLocked ? (
                <View style={styles.barWrap}>
                  <HairlineProgressBar
                    percent={recoveryPct}
                    color={tokens.textDisabled}
                    tokens={tokens}
                  />
                </View>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  back: { fontSize: 13, marginBottom: 14 },
  title: { fontSize: 22, fontWeight: '500' },
  sub: { fontSize: 12.5, lineHeight: 18, marginTop: 6, marginBottom: 14 },
  feedback: { fontFamily: MONO_FONT, fontSize: 11, marginBottom: 10 },
  list: { flex: 1 },
  card: { borderWidth: 1, padding: 13, marginBottom: 10, gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  appInfo: { flex: 1 },
  appName: { fontSize: 15, fontWeight: '500' },
  meta: { fontFamily: MONO_FONT, fontSize: 11, marginTop: 2 },
  desc: { fontSize: 12 },
  confirmBtns: { flexDirection: 'row', gap: 8, marginTop: 4 },
  btnSm: { paddingVertical: 8, paddingHorizontal: 11 },
  unlockBtn: { borderWidth: 1, paddingVertical: 7, paddingHorizontal: 11 },
  unlockText: { fontSize: 12, fontWeight: '500' },
  barWrap: { marginTop: 4 },
});
