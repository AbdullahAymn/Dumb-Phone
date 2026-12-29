import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ScreenContainer } from '../../src/components/ScreenContainer';
import { isDefaultSensitiveFinancialPackage } from '../../src/engine';
import { DumbPhoneService } from '../../src/native/DumbPhoneService';
import { useGuardStore } from '../../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../../src/theme/tokens';

export default function BankingCompatibilityScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const config = useGuardStore((s) => s.config);
  const permissions = useGuardStore((s) => s.permissions);
  const installedApps = useGuardStore((s) => s.installedApps);
  const setBankingSafeMode = useGuardStore((s) => s.setBankingSafeMode);
  const toggleSensitiveApp = useGuardStore((s) => s.toggleSensitiveApp);
  const refreshDeviceState = useGuardStore((s) => s.refreshDeviceState);
  const getDisplayLabel = useGuardStore((s) => s.getDisplayLabel);
  const tokens = getThemeTokens(config.theme);

  useEffect(() => {
    void refreshDeviceState();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshDeviceState();
      }
    });
    return () => sub.remove();
  }, [refreshDeviceState]);

  const sensitiveInstalled = useMemo(() => {
    const customSet = new Set(config.sensitivePackages);
    return installedApps
      .filter(
        (app) =>
          isDefaultSensitiveFinancialPackage(app.packageName) || customSet.has(app.packageName)
      )
      .map((app) => ({ ...app, displayLabel: getDisplayLabel(app.packageName, app.label) }))
      .sort((a, b) => a.displayLabel.localeCompare(b.displayLabel));
  }, [installedApps, config.sensitivePackages, getDisplayLabel]);

  const searchableApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return installedApps
      .map((app) => ({ ...app, displayLabel: getDisplayLabel(app.packageName, app.label) }))
      .filter(
        (app) =>
          app.displayLabel.toLowerCase().includes(q) ||
          app.packageName.toLowerCase().includes(q)
      )
      .sort((a, b) => a.displayLabel.localeCompare(b.displayLabel));
  }, [installedApps, query, getDisplayLabel]);

  const devConflict = Boolean(permissions.developerOptionsEnabled || permissions.usbDebuggingEnabled);
  const a11yConflict = permissions.accessibilityEnabled;

  const handleDisableAccessibility = async () => {
    const disabled = await DumbPhoneService.disableAccessibilityService();
    await refreshDeviceState();
    if (disabled) {
      setFeedback('Accessibility turned OFF automatically. Retry opening InstaPay now.');
    } else {
      await DumbPhoneService.openAccessibilitySettings();
      setFeedback('Turn off Dumb-Phone in Accessibility Settings so banking apps run.');
    }
  };

  return (
    <ScreenContainer tokens={tokens}>
      <View style={styles.topRow}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Text style={[styles.back, { color: tokens.textSecondary }]}>← Guard Hub</Text>
        </Pressable>
        <Pressable onPress={() => void refreshDeviceState()} hitSlop={8}>
          <Text style={[styles.refresh, { color: tokens.textSecondary }]}>Refresh ↻</Text>
        </Pressable>
      </View>

      <Text style={[styles.title, { color: tokens.textPrimary }]}>InstaPay & Banking Ready</Text>
      <Text style={[styles.sub, { color: tokens.textSecondary }]}>
        InstaPay Egypt and banking apps close with a white screen when an Accessibility Service or
        Developer Options is active. Dumb-Phone uses Usage Access instead so limits still work with
        Accessibility OFF.
      </Text>

      {feedback ? <Text style={[styles.feedback, { color: tokens.amber }]}>{feedback}</Text> : null}

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Master Mode Toggle */}
        <View style={[styles.card, { borderColor: tokens.border, backgroundColor: tokens.elevated }]}>
          <View style={styles.cardHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: tokens.textPrimary }]}>
                Banking-Safe Mode
              </Text>
              <Text style={[styles.cardBody, { color: tokens.textSecondary }]}>
                Keeps Accessibility auto-disabled and enforces your 15m social limits via Usage
                Access only.
              </Text>
            </View>
            <Pressable
              style={[
                styles.toggleBtn,
                {
                  borderColor: config.bankingSafeMode ? tokens.textPrimary : tokens.amber,
                  backgroundColor: config.bankingSafeMode ? tokens.ctaBg : 'transparent',
                },
              ]}
              onPress={async () => {
                const next = !config.bankingSafeMode;
                await setBankingSafeMode(next);
                setFeedback(
                  next
                    ? 'Banking-Safe Mode ON — Accessibility disabled if active.'
                    : 'Banking-Safe Mode OFF — Shorts/Reels Accessibility may be enabled manually.'
                );
              }}
            >
              <Text
                style={{
                  color: config.bankingSafeMode ? tokens.ctaFg : tokens.amber,
                  fontFamily: MONO_FONT,
                  fontSize: 11,
                  fontWeight: '600',
                }}
              >
                {config.bankingSafeMode ? 'ON' : 'OFF'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Check 1: Accessibility */}
        <View
          style={[
            styles.card,
            { borderColor: a11yConflict ? tokens.critical : tokens.border },
          ]}
        >
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: tokens.textPrimary }]}>
              1. Accessibility Service
            </Text>
            <Text
              style={[
                styles.status,
                { color: a11yConflict ? tokens.critical : tokens.textPrimary },
              ]}
            >
              {a11yConflict ? 'CONFLICT ⚠' : 'SAFE (OFF) ✓'}
            </Text>
          </View>
          <Text style={[styles.cardBody, { color: tokens.textSecondary }]}>
            {a11yConflict
              ? 'Active right now. Turn this OFF immediately before launching InstaPay or banking apps.'
              : 'Disabled. Banking apps cannot flag Dumb-Phone for Accessibility screen reading.'}
          </Text>
          {a11yConflict ? (
            <View style={styles.btnStack}>
              <Pressable
                style={[styles.btn, { backgroundColor: tokens.ctaBg, borderColor: tokens.ctaBg }]}
                onPress={() => void handleDisableAccessibility()}
              >
                <Text style={{ color: tokens.ctaFg, fontSize: 12.5, fontWeight: '500' }}>
                  Turn Off Accessibility Now (1-Tap)
                </Text>
              </Pressable>
              <Pressable
                style={[styles.btn, { borderColor: tokens.border }]}
                onPress={() => void DumbPhoneService.openAccessibilitySettings()}
              >
                <Text style={{ color: tokens.textSecondary, fontSize: 12 }}>
                  Open Accessibility Settings
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* Check 2: Developer Options / USB Debugging */}
        <View
          style={[
            styles.card,
            { borderColor: devConflict ? tokens.amber : tokens.border },
          ]}
        >
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: tokens.textPrimary }]}>
              2. Developer Options / USB Debug
            </Text>
            <Text
              style={[
                styles.status,
                { color: devConflict ? tokens.amber : tokens.textPrimary },
              ]}
            >
              {devConflict ? 'CONFLICT ⚠' : 'SAFE (OFF) ✓'}
            </Text>
          </View>
          <Text style={[styles.cardBody, { color: tokens.textSecondary }]}>
            {devConflict
              ? 'InstaPay Egypt blocks launch while Developer Options or USB Debugging is turned ON.'
              : 'Turned off — no developer-mode conflict detected.'}
          </Text>
          <Pressable
            style={[styles.btn, { borderColor: devConflict ? tokens.amber : tokens.border }]}
            onPress={() => void DumbPhoneService.openDeveloperOptionsSettings()}
          >
            <Text
              style={{
                color: devConflict ? tokens.amber : tokens.textSecondary,
                fontSize: 12,
                fontWeight: '500',
              }}
            >
              {devConflict ? 'Open Developer Options (Turn Off)' : 'Review Developer Options'}
            </Text>
          </Pressable>
        </View>

        {/* Check 3: Display Over Other Apps */}
        <View style={[styles.card, { borderColor: tokens.border }]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: tokens.textPrimary }]}>
              3. Display Over Other Apps
            </Text>
            <Text style={[styles.status, { color: tokens.textSecondary }]}>
              {permissions.overlayGranted ? 'GRANTED' : 'OFF ✓'}
            </Text>
          </View>
          <Text style={[styles.cardBody, { color: tokens.textSecondary }]}>
            Dumb-Phone hides the floating timer pill synchronously before launching banking apps.
            If a strict bank still flags overlay permission, disable it below.
          </Text>
          <Pressable
            style={[styles.btn, { borderColor: tokens.border }]}
            onPress={() => void DumbPhoneService.openOverlaySettings()}
          >
            <Text style={{ color: tokens.textSecondary, fontSize: 12 }}>
              Open Overlay Permission
            </Text>
          </Pressable>
        </View>

        {/* Check 4: Usage Access Engine */}
        <View
          style={[
            styles.card,
            { borderColor: permissions.usageStatsGranted ? tokens.border : tokens.amber },
          ]}
        >
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: tokens.textPrimary }]}>
              4. Usage Access Guard Engine
            </Text>
            <Text
              style={[
                styles.status,
                { color: permissions.usageStatsGranted ? tokens.textPrimary : tokens.amber },
              ]}
            >
              {permissions.usageStatsGranted ? 'ENABLED ✓' : 'REQUIRED'}
            </Text>
          </View>
          <Text style={[styles.cardBody, { color: tokens.textSecondary }]}>
            Runs your 15m social media limits and cooldown locks safely without Accessibility.
          </Text>
          {!permissions.usageStatsGranted ? (
            <Pressable
              style={[styles.btn, { borderColor: tokens.amber }]}
              onPress={() => void DumbPhoneService.openUsageAccessSettings()}
            >
              <Text style={{ color: tokens.amber, fontSize: 12, fontWeight: '500' }}>
                Enable Usage Access
              </Text>
            </Pressable>
          ) : null}
        </View>

        {/* Protected Sensitive Apps */}
        <Text style={[styles.secLabel, { color: tokens.textSecondary }]}>
          PROTECTED BANKING & SENSITIVE APPS ({sensitiveInstalled.length} INSTALLED)
        </Text>
        {sensitiveInstalled.length === 0 ? (
          <View style={[styles.card, { borderColor: tokens.border }]}>
            <Text style={[styles.cardBody, { color: tokens.textSecondary }]}>
              No built-in banking apps detected yet. Search below to protect any app manually.
            </Text>
          </View>
        ) : (
          sensitiveInstalled.map((app) => (
            <View
              key={`${app.packageName}-${app.profileTag ?? 'p'}`}
              style={[styles.appRow, { borderBottomColor: tokens.border }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.appName, { color: tokens.textPrimary }]}>
                  {app.displayLabel}
                </Text>
                <Text style={[styles.appPkg, { color: tokens.textDisabled }]}>
                  {app.packageName}
                </Text>
              </View>
              <Pressable
                style={[styles.miniBtn, { borderColor: tokens.textPrimary }]}
                onPress={async () => {
                  const ok = await DumbPhoneService.launchApp(app.packageName, app.profileTag);
                  if (!ok) {
                    setFeedback(`Could not launch ${app.displayLabel}.`);
                  }
                }}
              >
                <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT, fontSize: 10.5 }}>
                  Launch
                </Text>
              </Pressable>
            </View>
          ))
        )}

        <Text style={[styles.secLabel, { color: tokens.textSecondary, marginTop: 18 }]}>
          ADD / MANAGE CUSTOM SENSITIVE APPS
        </Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search installed apps..."
          placeholderTextColor={tokens.textDisabled}
          style={[styles.input, { color: tokens.textPrimary, borderColor: tokens.border }]}
        />
        {searchableApps.map((app) => {
          const isSens =
            isDefaultSensitiveFinancialPackage(app.packageName) ||
            config.sensitivePackages.includes(app.packageName);
          return (
            <Pressable
              key={`search-${app.packageName}-${app.profileTag ?? 'p'}`}
              style={[styles.appRow, { borderBottomColor: tokens.border }]}
              onPress={async () => {
                const res = await toggleSensitiveApp(app.packageName);
                setFeedback(
                  res.ok
                    ? res.sensitive
                      ? `${app.displayLabel} marked as Sensitive / Banking Safe.`
                      : `Removed sensitive tag from ${app.displayLabel}.`
                    : (res.error ?? 'Built-in protected app.')
                );
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.appName, { color: tokens.textPrimary }]}>
                  {app.displayLabel}
                </Text>
                <Text style={[styles.appPkg, { color: tokens.textDisabled }]}>
                  {app.packageName}
                </Text>
              </View>
              <Text
                style={{
                  color: isSens ? tokens.textPrimary : tokens.textSecondary,
                  fontFamily: MONO_FONT,
                  fontSize: 10.5,
                }}
              >
                {isSens ? 'PROTECTED ✓' : '+ Protect'}
              </Text>
            </Pressable>
          );
        })}

        <View style={[styles.tipBox, { borderColor: tokens.border, backgroundColor: tokens.elevated }]}>
          <Text style={[styles.cardBody, { color: tokens.textSecondary }]}>
            Tip: After turning off Accessibility and Developer Options, clear InstaPay&rsquo;s cache
            once (Settings → Apps → InstaPay → Storage → Clear Cache) if Android cached its failed
            startup state.
          </Text>
        </View>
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
  sub: { fontSize: 12, lineHeight: 17, marginTop: 6, marginBottom: 12 },
  feedback: { fontFamily: MONO_FONT, fontSize: 11, marginBottom: 10 },
  card: { borderWidth: 1, padding: 12, marginBottom: 10, gap: 7 },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: { fontSize: 14, fontWeight: '500', flex: 1 },
  cardBody: { fontSize: 11.5, lineHeight: 16 },
  status: { fontFamily: MONO_FONT, fontSize: 10 },
  toggleBtn: { borderWidth: 1, paddingVertical: 6, paddingHorizontal: 14 },
  btnStack: { gap: 6, marginTop: 2 },
  btn: { borderWidth: 1, paddingVertical: 10, alignItems: 'center', marginTop: 2 },
  secLabel: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    letterSpacing: 0.7,
    marginTop: 8,
    marginBottom: 6,
  },
  appRow: {
    borderBottomWidth: 1,
    paddingVertical: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  appName: { fontSize: 14 },
  appPkg: { fontFamily: MONO_FONT, fontSize: 10, marginTop: 2 },
  miniBtn: { borderWidth: 1, paddingVertical: 6, paddingHorizontal: 10 },
  input: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    marginBottom: 8,
  },
  tipBox: { borderWidth: 1, padding: 12, marginTop: 14, marginBottom: 12 },
});
