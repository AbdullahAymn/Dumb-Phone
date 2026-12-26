import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { validateDeepLinkParams } from '../src/engine';
import { DumbPhoneService } from '../src/native/DumbPhoneService';
import { useGuardStore } from '../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../src/theme/tokens';

export default function UnlockAppScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ pkg?: string }>();
  const validated = validateDeepLinkParams('unlock', params);

  const config = useGuardStore((s) => s.config);
  const installedApps = useGuardStore((s) => s.installedApps);
  const getDisplayLabel = useGuardStore((s) => s.getDisplayLabel);
  const tokens = getThemeTokens(config.theme);

  const pkg = validated?.pkg ?? '';
  const appInfo = installedApps.find((a) => a.packageName === pkg);
  const label = getDisplayLabel(pkg, appInfo?.label ?? pkg.split('.').pop() ?? pkg);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [authenticating, setAuthenticating] = useState(false);
  const autoPrompted = useRef(false);

  const runAuth = useCallback(async () => {
    if (!pkg || authenticating) return;
    setAuthenticating(true);
    setErrorMsg(null);
    const res = await DumbPhoneService.authenticateBiometric(pkg, label);
    setAuthenticating(false);
    if (res.authenticated) {
      router.replace('/');
      await DumbPhoneService.launchApp(pkg, appInfo?.profileTag);
      return;
    }
    setErrorMsg(
      res.error === 'NO_DEVICE_CREDENTIAL'
        ? 'No device PIN, pattern, or fingerprint configured in Android Settings.'
        : res.error === 'CANCELLED'
          ? 'Verification cancelled. Tap below to try again.'
          : (res.error ?? 'Authentication failed. Tap below to retry.')
    );
  }, [pkg, label, authenticating, router, appInfo?.profileTag]);

  useEffect(() => {
    if (validated && !autoPrompted.current) {
      autoPrompted.current = true;
      void runAuth();
    }
  }, [validated, runAuth]);

  if (!validated) {
    return (
      <ScreenContainer tokens={tokens} style={styles.center}>
        <Text style={[styles.title, { color: tokens.textPrimary }]}>Invalid unlock request</Text>
        <Pressable
          style={[styles.primaryBtn, { backgroundColor: tokens.ctaBg }]}
          onPress={() => router.replace('/')}
        >
          <Text style={[styles.primaryText, { color: tokens.ctaFg }]}>Return Home</Text>
        </Pressable>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer tokens={tokens} style={styles.center}>
      <Text style={[styles.badge, { color: tokens.amber, borderColor: tokens.amber }]}>
        APP LOCKED
      </Text>
      <Text style={[styles.title, { color: tokens.textPrimary }]}>{label}</Text>
      <Text style={[styles.sub, { color: tokens.textSecondary }]}>
        Verify with your fingerprint, face, or device PIN to open this app.
      </Text>

      {errorMsg ? (
        <View style={[styles.errBox, { borderColor: tokens.amber, backgroundColor: tokens.elevated }]}>
          <Text style={[styles.errText, { color: tokens.amber }]}>{errorMsg}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Pressable
          disabled={authenticating}
          style={[styles.primaryBtn, { backgroundColor: tokens.ctaBg, opacity: authenticating ? 0.6 : 1 }]}
          onPress={() => void runAuth()}
        >
          <Text style={[styles.primaryText, { color: tokens.ctaFg }]}>
            {authenticating ? 'Verifying…' : 'Unlock with Fingerprint / PIN'}
          </Text>
        </Pressable>
        <Pressable style={styles.linkBtn} onPress={() => router.replace('/')}>
          <Text style={[styles.linkText, { color: tokens.textSecondary }]}>Return Home</Text>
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
  title: { fontSize: 24, fontWeight: '500', textAlign: 'center' },
  sub: { fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 290 },
  errBox: { width: '100%', borderWidth: 1, padding: 12, marginTop: 4 },
  errText: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
  actions: { width: '100%', marginTop: 14, gap: 10 },
  primaryBtn: { paddingVertical: 14, alignItems: 'center', width: '100%' },
  primaryText: { fontSize: 14, fontWeight: '500' },
  linkBtn: { paddingVertical: 10, alignItems: 'center' },
  linkText: { fontSize: 12.5 },
});
