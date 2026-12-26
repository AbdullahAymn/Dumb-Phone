import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScreenContainer } from '../../src/components/ScreenContainer';
import { isCriticalSystemPackage } from '../../src/engine';
import { useGuardStore } from '../../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../../src/theme/tokens';

export default function AppsManagerScreen() {
  const router = useRouter();
  const [feedback, setFeedback] = useState<string | null>(null);

  const config = useGuardStore((s) => s.config);
  const installedApps = useGuardStore((s) => s.installedApps);
  const addGuardedApp = useGuardStore((s) => s.addGuardedApp);
  const requestRemoveGuardedApp = useGuardStore((s) => s.requestRemoveGuardedApp);
  const toggleLockedApp = useGuardStore((s) => s.toggleLockedApp);
  const toggleHidden = useGuardStore((s) => s.toggleHidden);
  const getDisplayLabel = useGuardStore((s) => s.getDisplayLabel);
  const tokens = getThemeTokens(config.theme);

  return (
    <ScreenContainer tokens={tokens}>
      <Pressable onPress={() => router.back()} hitSlop={10}>
        <Text style={[styles.back, { color: tokens.textSecondary }]}>← Guard Hub</Text>
      </Pressable>
      <Text style={[styles.title, { color: tokens.textPrimary }]}>Manage Apps</Text>
      <Text style={[styles.sub, { color: tokens.textSecondary }]}>
        Adding to Guarded takes 0s. Removing from Guarded enters a 24h cooling-off queue. Protected
        system apps cannot be blocked or hidden.
      </Text>

      {feedback ? <Text style={[styles.feedback, { color: tokens.amber }]}>{feedback}</Text> : null}

      <ScrollView>
        {installedApps.map((app) => {
          const protectedSys = isCriticalSystemPackage(app.packageName);
          const guarded = config.guardedPackages.includes(app.packageName);
          const locked = config.lockedPackages.includes(app.packageName);
          const hidden = config.hiddenPackages.includes(app.packageName);
          const display = getDisplayLabel(app.packageName, app.label);

          return (
            <View key={app.packageName} style={[styles.row, { borderBottomColor: tokens.border }]}>
              <View style={styles.info}>
                <Text style={[styles.label, { color: tokens.textPrimary }]}>
                  {display}
                  {app.profileTag === 'work' ? ' [W]' : ''}
                </Text>
                <Text style={[styles.pkg, { color: tokens.textDisabled }]}>{app.packageName}</Text>
              </View>

              {protectedSys ? (
                <Text style={[styles.protTag, { color: tokens.textSecondary }]}>PROTECTED</Text>
              ) : (
                <View style={styles.actions}>
                  <Pressable
                    style={[
                      styles.btn,
                      {
                        borderColor: locked ? tokens.amber : tokens.border,
                        backgroundColor: locked ? tokens.elevated : 'transparent',
                      },
                    ]}
                    onPress={async () => {
                      const res = await toggleLockedApp(app.packageName, display);
                      setFeedback(
                        res.ok
                          ? res.locked
                            ? `${display} locked with Fingerprint / PIN.`
                            : `Removed lock from ${display}.`
                          : (res.error ?? 'Authentication failed.')
                      );
                    }}
                  >
                    <Text
                      style={{
                        color: locked ? tokens.amber : tokens.textPrimary,
                        fontSize: 11,
                        fontFamily: MONO_FONT,
                      }}
                    >
                      {locked ? 'Locked' : 'Lock'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.btn,
                      {
                        borderColor: guarded ? tokens.amber : tokens.border,
                        backgroundColor: guarded ? tokens.elevated : 'transparent',
                      },
                    ]}
                    onPress={async () => {
                      if (guarded) {
                        const res = await requestRemoveGuardedApp(app.packageName);
                        setFeedback(
                          res.appliedImmediately
                            ? `Removed ${display}.`
                            : `Queued removal of ${display} (24h commitment delay).`
                        );
                      } else {
                        const res = await addGuardedApp(app.packageName);
                        setFeedback(res.ok ? `${display} guarded immediately.` : (res.error ?? ''));
                      }
                    }}
                  >
                    <Text
                      style={{
                        color: guarded ? tokens.amber : tokens.textPrimary,
                        fontSize: 11,
                        fontFamily: MONO_FONT,
                      }}
                    >
                      {guarded ? 'Guarded' : 'Guard'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.btn, { borderColor: tokens.border }]}
                    onPress={async () => {
                      await toggleHidden(app.packageName);
                      setFeedback(hidden ? `${display} unhidden.` : `${display} hidden.`);
                    }}
                  >
                    <Text style={{ color: tokens.textSecondary, fontSize: 11, fontFamily: MONO_FONT }}>
                      {hidden ? 'Unhide' : 'Hide'}
                    </Text>
                  </Pressable>
                </View>
              )}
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
  sub: { fontSize: 12, lineHeight: 17, marginTop: 6, marginBottom: 12 },
  feedback: { fontFamily: MONO_FONT, fontSize: 11, marginBottom: 10 },
  row: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  info: { flex: 1 },
  label: { fontSize: 14.5 },
  pkg: { fontFamily: MONO_FONT, fontSize: 10, marginTop: 2 },
  protTag: { fontFamily: MONO_FONT, fontSize: 10 },
  actions: { flexDirection: 'row', gap: 6 },
  btn: { borderWidth: 1, paddingVertical: 6, paddingHorizontal: 9 },
});
