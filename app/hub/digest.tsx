import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScreenContainer } from '../../src/components/ScreenContainer';
import { DumbPhoneService } from '../../src/native/DumbPhoneService';
import { useGuardStore } from '../../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../../src/theme/tokens';

function formatTime(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function DigestScreen() {
  const router = useRouter();
  const [feedback, setFeedback] = useState<string | null>(null);
  const config = useGuardStore((s) => s.config);
  const permissions = useGuardStore((s) => s.permissions);
  const digest = useGuardStore((s) => s.digest);
  const setNotificationShield = useGuardStore((s) => s.setNotificationShield);
  const refreshDeviceState = useGuardStore((s) => s.refreshDeviceState);
  const clearDigest = useGuardStore((s) => s.clearDigest);
  const tokens = getThemeTokens(config.theme);

  const handleToggleShield = async () => {
    const next = !config.notificationShieldEnabled;
    await setNotificationShield(next);
    setFeedback(
      next
        ? 'Notification Shield turned ON immediately.'
        : 'Notification Shield turned OFF immediately. Social notifications will appear normally.'
    );
  };

  return (
    <ScreenContainer tokens={tokens}>
      <Pressable onPress={() => router.back()} hitSlop={10}>
        <Text style={[styles.back, { color: tokens.textSecondary }]}>← Guard Hub</Text>
      </Pressable>
      <Text style={[styles.title, { color: tokens.textPrimary }]}>Silent Digest</Text>
      <Text style={[styles.sub, { color: tokens.textSecondary }]}>
        Guarded social pings batched quietly as plain text. Calls, alarms, and OTP codes are never
        blocked.
      </Text>

      <View
        style={[
          styles.controlCard,
          {
            borderColor: config.notificationShieldEnabled ? tokens.border : tokens.amber,
            backgroundColor: tokens.elevated,
          },
        ]}
      >
        <View style={styles.controlRow}>
          <View style={styles.controlInfo}>
            <Text style={[styles.controlTitle, { color: tokens.textPrimary }]}>
              Notification Shield
            </Text>
            <Text style={[styles.controlSub, { color: tokens.textSecondary }]}>
              {config.notificationShieldEnabled
                ? 'Active — mutes guarded social pings into this digest.'
                : 'Paused — toggle ON anytime (no 24h wait).'}
            </Text>
          </View>
          <Pressable
            style={[
              styles.toggleBtn,
              {
                borderColor: config.notificationShieldEnabled ? tokens.textPrimary : tokens.amber,
                backgroundColor: config.notificationShieldEnabled ? tokens.ctaBg : 'transparent',
              },
            ]}
            onPress={() => void handleToggleShield()}
          >
            <Text
              style={[
                styles.toggleText,
                { color: config.notificationShieldEnabled ? tokens.ctaFg : tokens.amber },
              ]}
            >
              {config.notificationShieldEnabled ? 'ON' : 'OFF'}
            </Text>
          </Pressable>
        </View>
        {!permissions.notificationListenerGranted ? (
          <Pressable
            style={[styles.permBtn, { borderColor: tokens.amber }]}
            onPress={async () => {
              await DumbPhoneService.openNotificationListenerSettings();
              await refreshDeviceState();
            }}
          >
            <Text style={[styles.permBtnText, { color: tokens.amber }]}>
              Enable Notification Access →
            </Text>
          </Pressable>
        ) : null}
        {feedback ? <Text style={[styles.feedback, { color: tokens.amber }]}>{feedback}</Text> : null}
      </View>

      <ScrollView style={styles.list}>
        {digest.length === 0 ? (
          <Text style={[styles.empty, { color: tokens.textSecondary }]}>
            Digest empty. No noisy pings.
          </Text>
        ) : (
          digest.map((item) => (
            <View key={item.id} style={[styles.card, { borderColor: tokens.border }]}>
              <View style={styles.head}>
                <Text style={[styles.app, { color: tokens.textPrimary }]}>{item.appLabel}</Text>
                <Text style={[styles.time, { color: tokens.textSecondary }]}>
                  {formatTime(item.postedAtWallMs)}
                </Text>
              </View>
              <Text style={[styles.text, { color: tokens.textSecondary }]}>
                {item.title ? `${item.title}: ` : ''}
                {item.text}
              </Text>
            </View>
          ))
        )}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: tokens.border }]}>
        <Text style={[styles.meta, { color: tokens.textDisabled }]}>
          Max 200 items · 7-day auto-prune
        </Text>
        <Pressable onPress={() => void clearDigest()} disabled={digest.length === 0}>
          <Text
            style={[
              styles.clear,
              { color: digest.length === 0 ? tokens.textDisabled : tokens.textSecondary },
            ]}
          >
            Clear All
          </Text>
        </Pressable>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  back: { fontSize: 13, marginBottom: 14 },
  title: { fontSize: 22, fontWeight: '500' },
  sub: { fontSize: 12.5, lineHeight: 18, marginTop: 6, marginBottom: 12 },
  controlCard: { borderWidth: 1, padding: 12, marginBottom: 12, gap: 8 },
  controlRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  controlInfo: { flex: 1 },
  controlTitle: { fontSize: 14, fontWeight: '500' },
  controlSub: { fontSize: 11.5, lineHeight: 16, marginTop: 2 },
  toggleBtn: { borderWidth: 1, paddingVertical: 7, paddingHorizontal: 14 },
  toggleText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '600' },
  permBtn: { borderWidth: 1, paddingVertical: 8, alignItems: 'center' },
  permBtnText: { fontFamily: MONO_FONT, fontSize: 11 },
  feedback: { fontFamily: MONO_FONT, fontSize: 10.5 },
  list: { flex: 1 },
  empty: { paddingVertical: 30, textAlign: 'center', fontSize: 13 },
  card: { borderWidth: 1, padding: 12, marginBottom: 8, gap: 4 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  app: { fontSize: 12.5, fontWeight: '500' },
  time: { fontFamily: MONO_FONT, fontSize: 10.5 },
  text: { fontSize: 12.5, lineHeight: 17 },
  footer: {
    borderTopWidth: 1,
    paddingTop: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  meta: { fontFamily: MONO_FONT, fontSize: 10.5 },
  clear: { fontSize: 12.5 },
});
