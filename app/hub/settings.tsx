import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScreenContainer } from '../../src/components/ScreenContainer';
import { formatDurationShort } from '../../src/engine';
import { useGuardStore } from '../../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../../src/theme/tokens';

export default function SettingsScreen() {
  const router = useRouter();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);

  const config = useGuardStore((s) => s.config);
  const pendingRelaxations = useGuardStore((s) => s.pendingRelaxations);
  const setTheme = useGuardStore((s) => s.setTheme);
  const setAutoLaunch = useGuardStore((s) => s.setAutoLaunch);
  const setPauseOnDailyLimit = useGuardStore((s) => s.setPauseOnDailyLimit);
  const setNotificationShield = useGuardStore((s) => s.setNotificationShield);
  const updateRule = useGuardStore((s) => s.updateRule);
  const cancelRelaxation = useGuardStore((s) => s.cancelRelaxation);
  const wipeAllData = useGuardStore((s) => s.wipeAllData);
  const getNowMonoMs = useGuardStore((s) => s.getNowMonoMs);
  const tokens = getThemeTokens(config.theme);

  const applyWithFeedback = async (
    label: string,
    promise: Promise<{ appliedImmediately: boolean; direction: string }>
  ) => {
    const res = await promise;
    if (res.direction === 'NEUTRAL') return;
    setFeedback(
      res.appliedImmediately
        ? `${label} tightened immediately (0s).`
        : `${label} relaxation queued for 24h.`
    );
  };

  return (
    <ScreenContainer tokens={tokens}>
      <Pressable onPress={() => router.back()} hitSlop={10}>
        <Text style={[styles.back, { color: tokens.textSecondary }]}>← Guard Hub</Text>
      </Pressable>
      <Text style={[styles.title, { color: tokens.textPrimary }]}>Rules & 24h Lock</Text>
      <Text style={[styles.sub, { color: tokens.textSecondary }]}>
        Tighter edits apply in 0s. Looser edits queue for 24h so weak moments cannot erase your
        rules.
      </Text>

      {feedback ? <Text style={[styles.feedback, { color: tokens.amber }]}>{feedback}</Text> : null}

      <ScrollView>
        {pendingRelaxations.map((item) => {
          const leftSec = Math.max(0, Math.ceil((item.activatesAtMonoMs - getNowMonoMs()) / 1000));
          return (
            <View
              key={item.key}
              style={[
                styles.pendingBox,
                { borderColor: tokens.amber, backgroundColor: tokens.elevated },
              ]}
            >
              <Text style={[styles.pendingHead, { color: tokens.amber }]}>
                PENDING RELAXATION · {formatDurationShort(leftSec)} LEFT
              </Text>
              <Text style={[styles.pendingBody, { color: tokens.textPrimary }]}>
                {item.label}: {item.oldValueJson} → {item.newValueJson}
              </Text>
              <Pressable
                style={[styles.cancelBtn, { borderColor: tokens.amber }]}
                onPress={async () => {
                  await cancelRelaxation(item.key);
                  setFeedback(`Cancelled pending edit for ${item.label}.`);
                }}
              >
                <Text style={{ color: tokens.amber, fontSize: 12, fontWeight: '500' }}>
                  Cancel Weak-Moment Edit
                </Text>
              </Pressable>
            </View>
          );
        })}

        <View style={[styles.section, { borderColor: tokens.border }]}>
          <Text style={[styles.secHead, { color: tokens.textSecondary }]}>DISPLAY & LAUNCHER</Text>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: tokens.textPrimary }]}>Surface theme</Text>
            <Pressable
              style={[styles.chip, { borderColor: tokens.border }]}
              onPress={() => void setTheme(config.theme === 'oled' ? 'eink' : 'oled')}
            >
              <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT, fontSize: 11 }}>
                {config.theme === 'oled' ? 'OLED #000' : 'E-INK'}
              </Text>
            </Pressable>
          </View>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: tokens.textPrimary }]}>
              Auto-launch on 1 match
            </Text>
            <Pressable
              style={[styles.chip, { borderColor: tokens.border }]}
              onPress={() => void setAutoLaunch(!config.autoLaunchOnUniqueMatch)}
            >
              <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT, fontSize: 11 }}>
                {config.autoLaunchOnUniqueMatch ? 'ON' : 'OFF'}
              </Text>
            </Pressable>
          </View>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: tokens.textPrimary }]}>
              5s pause over daily limit
            </Text>
            <Pressable
              style={[styles.chip, { borderColor: tokens.border }]}
              onPress={() => void setPauseOnDailyLimit(!config.pauseOnDailyLimitExceeded)}
            >
              <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT, fontSize: 11 }}>
                {config.pauseOnDailyLimitExceeded ? 'ON' : 'OFF'}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={[styles.section, { borderColor: tokens.border }]}>
          <Text style={[styles.secHead, { color: tokens.textSecondary }]}>
            COMMITMENT PARAMETERS
          </Text>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: tokens.textPrimary }]}>
              Shared quota ({Math.round(config.baseQuotaSeconds / 60)}m)
            </Text>
            <View style={styles.pair}>
              <Pressable
                style={[styles.chip, { borderColor: tokens.border }]}
                onPress={() =>
                  void applyWithFeedback(
                    'Daily quota',
                    updateRule('baseQuotaSeconds', Math.max(300, config.baseQuotaSeconds - 300))
                  )
                }
              >
                <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT, fontSize: 11 }}>
                  -5m
                </Text>
              </Pressable>
              <Pressable
                style={[styles.chip, { borderColor: tokens.border }]}
                onPress={() =>
                  void applyWithFeedback(
                    'Daily quota',
                    updateRule('baseQuotaSeconds', config.baseQuotaSeconds + 300)
                  )
                }
              >
                <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT, fontSize: 11 }}>
                  +5m
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: tokens.textPrimary }]}>
              Cooldown ({Math.round(config.cooldownSeconds / 60)}m)
            </Text>
            <View style={styles.pair}>
              <Pressable
                style={[styles.chip, { borderColor: tokens.border }]}
                onPress={() =>
                  void applyWithFeedback(
                    'Cooldown',
                    updateRule('cooldownSeconds', config.cooldownSeconds + 300)
                  )
                }
              >
                <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT, fontSize: 11 }}>
                  +5m
                </Text>
              </Pressable>
              <Pressable
                style={[styles.chip, { borderColor: tokens.border }]}
                onPress={() =>
                  void applyWithFeedback(
                    'Cooldown',
                    updateRule('cooldownSeconds', Math.max(300, config.cooldownSeconds - 300))
                  )
                }
              >
                <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT, fontSize: 11 }}>
                  -5m
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: tokens.textPrimary }]}>
              Shorts/Reels blocker
            </Text>
            <Pressable
              style={[styles.chip, { borderColor: tokens.border }]}
              onPress={() =>
                void applyWithFeedback(
                  'Shorts blocker',
                  updateRule('shortsBlockerEnabled', !config.shortsBlockerEnabled)
                )
              }
            >
              <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT, fontSize: 11 }}>
                {config.shortsBlockerEnabled ? 'ON' : 'OFF'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: tokens.textPrimary }]}>
              Notification shield (instant)
            </Text>
            <Pressable
              style={[styles.chip, { borderColor: tokens.border }]}
              onPress={async () => {
                const next = !config.notificationShieldEnabled;
                await setNotificationShield(next);
                setFeedback(
                  next
                    ? 'Notification shield turned ON immediately (0s).'
                    : 'Notification shield turned OFF immediately (0s).'
                );
              }}
            >
              <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT, fontSize: 11 }}>
                {config.notificationShieldEnabled ? 'ON' : 'OFF'}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={[styles.section, { borderColor: tokens.border }]}>
          <Text style={[styles.secHead, { color: tokens.textSecondary }]}>PRIVACY (OWASP M6)</Text>
          <Text style={[styles.privacyCopy, { color: tokens.textSecondary }]}>
            100% local on-device storage. Zero servers, zero telemetry, zero ads.
          </Text>
          {confirmWipe ? (
            <View style={styles.pair}>
              <Pressable
                style={[styles.wipeBtn, { borderColor: tokens.critical }]}
                onPress={async () => {
                  await wipeAllData();
                  setConfirmWipe(false);
                  setFeedback('All local data wiped.');
                }}
              >
                <Text style={{ color: tokens.critical, fontSize: 12, fontWeight: '500' }}>
                  Confirm Wipe
                </Text>
              </Pressable>
              <Pressable
                style={[styles.wipeBtn, { borderColor: tokens.border }]}
                onPress={() => setConfirmWipe(false)}
              >
                <Text style={{ color: tokens.textSecondary, fontSize: 12 }}>Cancel</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              style={[styles.wipeBtn, { borderColor: tokens.critical }]}
              onPress={() => setConfirmWipe(true)}
            >
              <Text style={{ color: tokens.critical, fontSize: 12.5 }}>Wipe All Local Data</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  back: { fontSize: 13, marginBottom: 14 },
  title: { fontSize: 22, fontWeight: '500' },
  sub: { fontSize: 12, lineHeight: 17, marginTop: 6, marginBottom: 12 },
  feedback: { fontFamily: MONO_FONT, fontSize: 11, marginBottom: 10 },
  pendingBox: { borderWidth: 1, padding: 12, marginBottom: 12, gap: 6 },
  pendingHead: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '600' },
  pendingBody: { fontSize: 12.5 },
  cancelBtn: { borderWidth: 1, paddingVertical: 8, alignItems: 'center', marginTop: 4 },
  section: { borderWidth: 1, padding: 13, marginBottom: 12, gap: 10 },
  secHead: { fontFamily: MONO_FONT, fontSize: 10, letterSpacing: 0.7 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowLabel: { fontSize: 13.5, flex: 1 },
  pair: { flexDirection: 'row', gap: 6 },
  chip: { borderWidth: 1, paddingVertical: 5, paddingHorizontal: 10 },
  privacyCopy: { fontSize: 12, lineHeight: 17 },
  wipeBtn: { flex: 1, borderWidth: 1, paddingVertical: 10, alignItems: 'center', marginTop: 4 },
});
