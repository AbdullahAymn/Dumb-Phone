import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { DumbPhoneService } from '../src/native/DumbPhoneService';
import { useGuardStore } from '../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../src/theme/tokens';

export default function OnboardingScreen() {
  const router = useRouter();
  const config = useGuardStore((s) => s.config);
  const permissions = useGuardStore((s) => s.permissions);
  const refreshDeviceState = useGuardStore((s) => s.refreshDeviceState);
  const completeOnboarding = useGuardStore((s) => s.completeOnboarding);
  const tokens = getThemeTokens(config.theme);

  const steps: Array<{
    title: string;
    disclosure: string;
    granted: boolean;
    onPress: () => Promise<boolean>;
  }> = [
    {
      title: '1. Default Home Launcher',
      disclosure:
        'Sets Dumb-Phone as your text-only Home Screen. Fully revocable anytime in Android Settings.',
      granted: permissions.isDefaultHome,
      onPress: () => DumbPhoneService.openDefaultHomeSettings(),
    },
    {
      title: '2. Usage Access (Screen Time)',
      disclosure:
        'Reads on-device foreground durations since 04:00 AM to display Today’s Screen Time warning.',
      granted: permissions.usageStatsGranted,
      onPress: () => DumbPhoneService.openUsageAccessSettings(),
    },
    {
      title: '3. Accessibility Service (Prominent Disclosure)',
      disclosure:
        'Inspects only foreground package transitions and video-player view IDs (YouTube Shorts / Reels) strictly on-device to enforce your limits. Password fields, Phone, Settings, and Emergency apps are ALWAYS ignored. Zero data leaves your phone.',
      granted: permissions.accessibilityEnabled,
      onPress: () => DumbPhoneService.openAccessibilitySettings(),
    },
    {
      title: '4. Floating Timer Overlay',
      disclosure:
        'Displays a compact non-blocking monochrome countdown pill while inside guarded social apps.',
      granted: permissions.overlayGranted,
      onPress: () => DumbPhoneService.openOverlaySettings(),
    },
    {
      title: '5. Notification Listener (Prominent Disclosure)',
      disclosure:
        'Silences notifications from guarded social apps and batches them into a local text digest. Calls, alarms, system alerts, and OTP/2FA codes are NEVER blocked.',
      granted: permissions.notificationListenerGranted,
      onPress: () => DumbPhoneService.openNotificationListenerSettings(),
    },
    {
      title: '6. Battery Optimization Exemption',
      disclosure:
        'Prevents aggressive OEM task killers from stopping your active cooldown timer. The service performs zero idle polling.',
      granted: permissions.batteryOptimizationIgnored,
      onPress: () => DumbPhoneService.requestIgnoreBatteryOptimizations(),
    },
  ];

  return (
    <ScreenContainer tokens={tokens}>
      <Pressable onPress={() => router.back()} hitSlop={10}>
        <Text style={[styles.back, { color: tokens.textSecondary }]}>← Back</Text>
      </Pressable>
      <Text style={[styles.title, { color: tokens.textPrimary }]}>Setup & Disclosures</Text>
      <Text style={[styles.sub, { color: tokens.textSecondary }]}>
        Every permission is optional, revocable, and processed 100% locally. No root, no device
        admin lock-in, no network access.
      </Text>

      <ScrollView style={styles.list}>
        {steps.map((step) => (
          <View key={step.title} style={[styles.card, { borderColor: tokens.border }]}>
            <View style={styles.head}>
              <Text style={[styles.stepTitle, { color: tokens.textPrimary }]}>{step.title}</Text>
              <Text
                style={[
                  styles.status,
                  { color: step.granted ? tokens.textPrimary : tokens.amber },
                ]}
              >
                {step.granted ? 'READY' : 'NEEDED'}
              </Text>
            </View>
            <Text style={[styles.copy, { color: tokens.textSecondary }]}>{step.disclosure}</Text>
            <Pressable
              style={[styles.btn, { borderColor: tokens.border, backgroundColor: tokens.elevated }]}
              onPress={async () => {
                await step.onPress();
                await refreshDeviceState();
              }}
            >
              <Text style={{ color: tokens.textPrimary, fontSize: 12, fontWeight: '500' }}>
                {step.granted ? 'Review Setting' : 'Open Setting'}
              </Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>

      <Pressable
        style={[styles.primaryBtn, { backgroundColor: tokens.ctaBg }]}
        onPress={() => {
          completeOnboarding();
          router.replace('/');
        }}
      >
        <Text style={{ color: tokens.ctaFg, fontSize: 14, fontWeight: '500' }}>
          Finish & Open Home Screen
        </Text>
      </Pressable>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  back: { fontSize: 13, marginBottom: 14 },
  title: { fontSize: 22, fontWeight: '500' },
  sub: { fontSize: 12, lineHeight: 17, marginTop: 6, marginBottom: 14 },
  list: { flex: 1 },
  card: { borderWidth: 1, padding: 12, marginBottom: 10, gap: 6 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  stepTitle: { fontSize: 13.5, fontWeight: '500', flex: 1 },
  status: { fontFamily: MONO_FONT, fontSize: 10 },
  copy: { fontSize: 11.5, lineHeight: 16 },
  btn: { borderWidth: 1, paddingVertical: 8, alignItems: 'center', marginTop: 2 },
  primaryBtn: { paddingVertical: 14, alignItems: 'center', marginTop: 10 },
});
