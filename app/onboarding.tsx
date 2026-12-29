import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { DumbPhoneService } from '../src/native/DumbPhoneService';
import { useGuardStore } from '../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../src/theme/tokens';

interface SetupStep {
  title: string;
  tag: 'REQUIRED' | 'OPTIONAL' | 'RECOMMENDED';
  disclosure: string;
  granted: boolean;
  primaryLabel: string;
  onPrimary: () => Promise<boolean>;
  secondaryLabel?: string;
  onSecondary?: () => Promise<boolean>;
}

export default function OnboardingScreen() {
  const router = useRouter();
  const config = useGuardStore((s) => s.config);
  const permissions = useGuardStore((s) => s.permissions);
  const refreshDeviceState = useGuardStore((s) => s.refreshDeviceState);
  const completeOnboarding = useGuardStore((s) => s.completeOnboarding);
  const markOnboardingSeen = useGuardStore((s) => s.markOnboardingSeen);
  const dismissSetupPromptForSession = useGuardStore((s) => s.dismissSetupPromptForSession);
  const tokens = getThemeTokens(config.theme);

  useEffect(() => {
    void markOnboardingSeen();
    void refreshDeviceState();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshDeviceState();
      }
    });
    return () => sub.remove();
  }, [markOnboardingSeen, refreshDeviceState]);

  const requiredActiveCount = [
    permissions.isDefaultHome,
    permissions.usageStatsGranted,
  ].filter(Boolean).length;

  const needsRestrictedSettingsHelp = !permissions.notificationListenerGranted;

  const steps: SetupStep[] = [
    {
      title: '1. Default Home Launcher',
      tag: 'REQUIRED',
      disclosure:
        'Sets Dumb-Phone as your real Home Screen when pressing Home. Fully revocable anytime in Android Settings.',
      granted: permissions.isDefaultHome,
      primaryLabel: permissions.isDefaultHome
        ? 'Review Default Home'
        : 'Set as Default Launcher',
      onPrimary: () => DumbPhoneService.openDefaultHomeSettings(),
      secondaryLabel: permissions.isDefaultHome ? undefined : 'Open Default Home Settings',
      onSecondary: permissions.isDefaultHome
        ? undefined
        : () => DumbPhoneService.openHomeSettingsPage(),
    },
    {
      title: '2. Usage Access (Screen Time & 15m Social Quota)',
      tag: 'REQUIRED',
      disclosure:
        'Powers today’s Screen Time AND enforces your 15m social media limits safely WITHOUT Accessibility, so InstaPay and banking apps keep working normally.',
      granted: permissions.usageStatsGranted,
      primaryLabel: permissions.usageStatsGranted
        ? 'Review Usage Access'
        : 'Open Usage Access Settings',
      onPrimary: () => DumbPhoneService.openUsageAccessSettings(),
    },
    {
      title: '3. Display Over Other Apps (Floating Timer Pill)',
      tag: 'OPTIONAL',
      disclosure:
        'Shows a small countdown pill only while inside guarded social apps (automatically hidden before launching banking apps). Disable if a strict bank flags overlay permission.',
      granted: permissions.overlayGranted,
      primaryLabel: permissions.overlayGranted
        ? 'Review Overlay Permission'
        : 'Open Overlay Settings',
      onPrimary: () => DumbPhoneService.openOverlaySettings(),
    },
    {
      title: '4. Notification Listener (Silent Social Digest)',
      tag: 'OPTIONAL',
      disclosure:
        'Silences notifications from guarded social apps and batches them into a local text digest. Calls, alarms, system alerts, banking apps, and OTP/2FA codes are NEVER blocked.',
      granted: permissions.notificationListenerGranted,
      primaryLabel: permissions.notificationListenerGranted
        ? 'Review Notification Access'
        : 'Open Notification Access',
      onPrimary: () => DumbPhoneService.openNotificationListenerSettings(),
    },
    {
      title: '5. Unrestricted Battery (Prevent Timer Stops)',
      tag: 'RECOMMENDED',
      disclosure:
        'Prevents aggressive OEM task killers from stopping your active cooldown timer. Zero idle polling when screen is off.',
      granted: permissions.batteryOptimizationIgnored,
      primaryLabel: permissions.batteryOptimizationIgnored
        ? 'Battery Exemption Active'
        : 'Allow Unrestricted Battery',
      onPrimary: () => DumbPhoneService.requestIgnoreBatteryOptimizations(),
    },
    {
      title: '6. Accessibility Service (Shorts/Reels Blocker Only)',
      tag: 'OPTIONAL',
      disclosure:
        'Keep OFF if you use InstaPay Egypt or banking apps — those apps refuse to open while any third-party Accessibility Service is enabled. Only needed for optional YouTube Shorts / Reels auto-back.',
      granted: permissions.accessibilityEnabled,
      primaryLabel: permissions.accessibilityEnabled
        ? 'Turn Off for InstaPay / Banks'
        : 'Keep OFF (Recommended)',
      onPrimary: () =>
        permissions.accessibilityEnabled
          ? DumbPhoneService.disableAccessibilityService()
          : DumbPhoneService.openAccessibilitySettings(),
    },
  ];

  const handleOpenHome = () => {
    void markOnboardingSeen();
    completeOnboarding();
    dismissSetupPromptForSession();
    router.replace('/');
  };

  const handleRequestDefaultNow = async () => {
    await DumbPhoneService.openDefaultHomeSettings();
    await refreshDeviceState();
  };

  return (
    <ScreenContainer tokens={tokens}>
      <View style={styles.topRow}>
        <Text style={[styles.progressBadge, { color: tokens.textPrimary, borderColor: tokens.border }]}>
          REQUIRED SETUP · {requiredActiveCount} OF 2 ACTIVE
        </Text>
        <Pressable onPress={() => void refreshDeviceState()} hitSlop={8}>
          <Text style={[styles.refreshText, { color: tokens.textSecondary }]}>Refresh ↻</Text>
        </Pressable>
      </View>

      <Text style={[styles.title, { color: tokens.textPrimary }]}>Make Dumb-Phone Your Home</Text>
      <Text style={[styles.sub, { color: tokens.textSecondary }]}>
        Complete the required settings below so Dumb-Phone replaces your Home Screen and enforces
        your limits. Zero root, zero device admin lock-in, 100% local.
      </Text>

      <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
        {needsRestrictedSettingsHelp ? (
          <View
            style={[
              styles.helpCard,
              { borderColor: tokens.amber, backgroundColor: tokens.elevated },
            ]}
          >
            <Text style={[styles.helpTitle, { color: tokens.amber }]}>
              Android 13+ Restricted Settings
            </Text>
            <Text style={[styles.copy, { color: tokens.textSecondary }]}>
              If Android greys out Accessibility or Notifications with &ldquo;Restricted setting&rdquo;,
              tap below → tap ⋮ (top right) → Allow restricted settings.
            </Text>
            <Pressable
              style={[styles.btn, { borderColor: tokens.amber }]}
              onPress={() => void DumbPhoneService.openAppDetailsSettings()}
            >
              <Text style={{ color: tokens.amber, fontSize: 12, fontWeight: '500' }}>
                Open App Info (Allow Restricted Settings)
              </Text>
            </Pressable>
          </View>
        ) : null}

        {steps.map((step) => {
          const isPrimaryStep = step.tag === 'REQUIRED' && !step.granted;
          return (
            <View
              key={step.title}
              style={[
                styles.card,
                {
                  borderColor:
                    step.title.startsWith('1.') && !step.granted
                      ? tokens.textPrimary
                      : tokens.border,
                },
              ]}
            >
              <View style={styles.head}>
                <Text style={[styles.stepTitle, { color: tokens.textPrimary }]}>{step.title}</Text>
                <Text
                  style={[
                    styles.status,
                    {
                      color: step.granted
                        ? tokens.textPrimary
                        : step.tag === 'REQUIRED'
                          ? tokens.amber
                          : tokens.textSecondary,
                    },
                  ]}
                >
                  {step.granted ? 'ENABLED ✓' : step.tag}
                </Text>
              </View>
              <Text style={[styles.copy, { color: tokens.textSecondary }]}>{step.disclosure}</Text>

              <Pressable
                style={[
                  styles.btn,
                  isPrimaryStep && step.title.startsWith('1.')
                    ? { backgroundColor: tokens.ctaBg, borderColor: tokens.ctaBg }
                    : { borderColor: tokens.border, backgroundColor: tokens.elevated },
                ]}
                onPress={async () => {
                  await step.onPrimary();
                  await refreshDeviceState();
                }}
              >
                <Text
                  style={{
                    color:
                      isPrimaryStep && step.title.startsWith('1.')
                        ? tokens.ctaFg
                        : tokens.textPrimary,
                    fontSize: 12.5,
                    fontWeight: '500',
                  }}
                >
                  {step.primaryLabel}
                </Text>
              </Pressable>

              {step.secondaryLabel && step.onSecondary ? (
                <Pressable
                  style={[styles.btn, { borderColor: tokens.border, backgroundColor: 'transparent' }]}
                  onPress={async () => {
                    await step.onSecondary?.();
                    await refreshDeviceState();
                  }}
                >
                  <Text style={{ color: tokens.textSecondary, fontSize: 12 }}>
                    {step.secondaryLabel}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.footerActions}>
        {permissions.isDefaultHome ? (
          <Pressable
            style={[styles.primaryBtn, { backgroundColor: tokens.ctaBg }]}
            onPress={handleOpenHome}
          >
            <Text style={{ color: tokens.ctaFg, fontSize: 14, fontWeight: '500' }}>
              Start Using Dumb-Phone
            </Text>
          </Pressable>
        ) : (
          <>
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: tokens.ctaBg }]}
              onPress={() => void handleRequestDefaultNow()}
            >
              <Text style={{ color: tokens.ctaFg, fontSize: 14, fontWeight: '500' }}>
                Set as Default Launcher Now
              </Text>
            </Pressable>
            <Pressable style={styles.skipBtn} onPress={handleOpenHome}>
              <Text style={{ color: tokens.textSecondary, fontSize: 12 }}>
                Preview Home Screen First →
              </Text>
            </Pressable>
          </>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  progressBadge: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    letterSpacing: 0.7,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  refreshText: { fontFamily: MONO_FONT, fontSize: 11 },
  title: { fontSize: 22, fontWeight: '500' },
  sub: { fontSize: 12, lineHeight: 17, marginTop: 6, marginBottom: 12 },
  list: { flex: 1 },
  helpCard: { borderWidth: 1, padding: 12, marginBottom: 10, gap: 7 },
  helpTitle: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '600', letterSpacing: 0.4 },
  card: { borderWidth: 1, padding: 12, marginBottom: 10, gap: 7 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  stepTitle: { fontSize: 13.5, fontWeight: '500', flex: 1 },
  status: { fontFamily: MONO_FONT, fontSize: 10 },
  copy: { fontSize: 11.5, lineHeight: 16 },
  btn: { borderWidth: 1, paddingVertical: 10, alignItems: 'center', marginTop: 2 },
  footerActions: { marginTop: 10, gap: 6 },
  primaryBtn: { paddingVertical: 14, alignItems: 'center' },
  skipBtn: { paddingVertical: 8, alignItems: 'center' },
});
