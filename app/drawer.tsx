import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { AppActionMenuModal } from '../src/components/AppActionMenuModal';
import { ScreenContainer } from '../src/components/ScreenContainer';
import {
  evaluateSocialAccess,
  formatMMSS,
  isExceptionActiveForPackage,
  isVacationActiveNow,
  type InstalledApp,
} from '../src/engine';
import { DumbPhoneService } from '../src/native/DumbPhoneService';
import { useGuardStore } from '../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../src/theme/tokens';

const ROW_HEIGHT = 48;

export default function DrawerScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [selectedApp, setSelectedApp] = useState<InstalledApp | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const config = useGuardStore((s) => s.config);
  const runtime = useGuardStore((s) => s.runtime);
  const exceptions = useGuardStore((s) => s.exceptions);
  const upcomingVacation = useGuardStore((s) => s.upcomingVacation);
  const installedApps = useGuardStore((s) => s.installedApps);
  const getDisplayLabel = useGuardStore((s) => s.getDisplayLabel);
  const getNowMonoMs = useGuardStore((s) => s.getNowMonoMs);

  const tokens = getThemeTokens(config.theme);

  const visibleApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return installedApps
      .filter((app) => !config.hiddenPackages.includes(app.packageName))
      .map((app) => ({ ...app, displayLabel: getDisplayLabel(app.packageName, app.label) }))
      .filter((app) => {
        if (!q) return true;
        return (
          app.displayLabel.toLowerCase().includes(q) ||
          app.label.toLowerCase().includes(q) ||
          (q === 'work' && app.profileTag === 'work')
        );
      })
      .sort((a, b) => a.displayLabel.localeCompare(b.displayLabel));
  }, [installedApps, config.hiddenPackages, query, getDisplayLabel]);

  const handleOpenApp = useCallback(
    async (app: InstalledApp) => {
      const displayLabel = getDisplayLabel(app.packageName, app.label);
      if (config.lockedPackages.includes(app.packageName)) {
        Keyboard.dismiss();
        const auth = await DumbPhoneService.authenticateBiometric(app.packageName, displayLabel);
        if (!auth.authenticated) {
          setFeedback(
            auth.error === 'CANCELLED'
              ? `Unlock cancelled for ${displayLabel}.`
              : `Authentication required for ${displayLabel}.`
          );
          return;
        }
      }

      const nowWall = Date.now();
      const nowMono = getNowMonoMs();
      const decision = evaluateSocialAccess({
        packageName: app.packageName,
        runtime,
        config,
        nowWallMs: nowWall,
        nowMonoMs: nowMono,
        isVacationActive: isVacationActiveNow(upcomingVacation, nowWall),
        isExceptionActiveForPkg: isExceptionActiveForPackage(exceptions, app.packageName, nowMono),
      });

      if (decision.action === 'SHOW_LOCK_COOLDOWN') {
        router.push({
          pathname: '/lock',
          params: { pkg: app.packageName, reason: 'cooldown' },
        });
        return;
      }
      if (decision.action === 'SHOW_LOCK_EXHAUSTED') {
        router.push({
          pathname: '/lock',
          params: { pkg: app.packageName, reason: 'exhausted' },
        });
        return;
      }
      if (decision.action === 'SHOW_GATE_BASE') {
        router.push({
          pathname: '/gate',
          params: { pkg: app.packageName, mode: 'base' },
        });
        return;
      }
      if (decision.action === 'SHOW_GATE_OVERTIME') {
        router.push({
          pathname: '/gate',
          params: { pkg: app.packageName, mode: 'overtime' },
        });
        return;
      }

      await DumbPhoneService.launchApp(app.packageName, app.profileTag);
      setFeedback(`Launched ${displayLabel}`);
    },
    [runtime, config, upcomingVacation, exceptions, router, getDisplayLabel, getNowMonoMs]
  );

  const handleQueryChange = (text: string) => {
    setQuery(text);
    setFeedback(null);
    if (!config.autoLaunchOnUniqueMatch || text.trim().length < 2) return;
    const q = text.trim().toLowerCase();
    const matches = installedApps.filter(
      (a) =>
        !config.hiddenPackages.includes(a.packageName) &&
        getDisplayLabel(a.packageName, a.label).toLowerCase().includes(q)
    );
    if (matches.length === 1 && matches[0]) {
      void handleOpenApp(matches[0]);
    }
  };

  const getRowMeta = (app: InstalledApp): string => {
    const tags: string[] = [];
    if (config.lockedPackages.includes(app.packageName)) tags.push('[LOCK]');
    if (app.profileTag === 'work') tags.push('[W]');
    if (config.favoritePackages.includes(app.packageName)) tags.push('HOME');
    if (app.packageName === 'com.google.android.youtube' && config.shortsBlockerEnabled) {
      tags.push('shorts blocked');
    } else if (config.guardedPackages.includes(app.packageName)) {
      const nowWall = Date.now();
      const nowMono = getNowMonoMs();
      if (isVacationActiveNow(upcomingVacation, nowWall)) {
        tags.push('break pass');
      } else if (runtime.cooldownUntilMonoMs !== null && nowMono < runtime.cooldownUntilMonoMs) {
        tags.push(`locked · ${formatMMSS(Math.ceil((runtime.cooldownUntilMonoMs - nowMono) / 1000))}`);
      } else {
        tags.push(`${formatMMSS(runtime.baseQuotaRemainingSeconds)} left`);
      }
    }
    return tags.join(' · ');
  };

  return (
    <ScreenContainer tokens={tokens}>
      <View style={[styles.searchBlock, { borderBottomColor: tokens.border }]}>
        <View style={styles.topRow}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={[styles.backText, { color: tokens.textSecondary }]}>← Home</Text>
          </Pressable>
          <Text
            style={[
              styles.badge,
              {
                borderColor:
                  visibleApps.length === 1 && query.trim().length > 0
                    ? tokens.textPrimary
                    : tokens.border,
                color:
                  visibleApps.length === 1 && query.trim().length > 0
                    ? tokens.textPrimary
                    : tokens.textSecondary,
              },
            ]}
          >
            {visibleApps.length === 1 && query.trim().length > 0
              ? 'AUTO-LAUNCH · 1 MATCH'
              : 'AUTO-LAUNCH ON 1 MATCH'}
          </Text>
        </View>
        <TextInput
          autoFocus
          value={query}
          onChangeText={handleQueryChange}
          placeholder="Search apps..."
          placeholderTextColor={tokens.textDisabled}
          style={[
            styles.input,
            { color: tokens.textPrimary, borderBottomColor: tokens.textDisabled },
          ]}
        />
      </View>

      {feedback ? (
        <Text style={[styles.feedback, { color: tokens.textSecondary }]}>{feedback}</Text>
      ) : null}

      <FlatList
        keyboardShouldPersistTaps="handled"
        data={visibleApps}
        keyExtractor={(item) => `${item.packageName}-${item.profileTag ?? 'p'}`}
        getItemLayout={(_, index) => ({
          length: ROW_HEIGHT,
          offset: ROW_HEIGHT * index,
          index,
        })}
        renderItem={({ item }) => {
          const meta = getRowMeta(item);
          return (
            <Pressable
              style={[styles.row, { borderBottomColor: tokens.border }]}
              onPress={() => void handleOpenApp(item)}
              onLongPress={() => {
                Keyboard.dismiss();
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                setSelectedApp(item);
              }}
              delayLongPress={650}
            >
              <Text style={[styles.rowLabel, { color: tokens.textPrimary }]} numberOfLines={1}>
                {item.displayLabel}
              </Text>
              {meta ? (
                <Text style={[styles.rowMeta, { color: tokens.textSecondary }]}>{meta}</Text>
              ) : null}
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: tokens.textSecondary }]}>No matching apps.</Text>
        }
      />

      <AppActionMenuModal
        app={selectedApp}
        tokens={tokens}
        onClose={() => setSelectedApp(null)}
        onFeedback={(msg) => setFeedback(msg)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  searchBlock: { borderBottomWidth: 1, paddingBottom: 12, gap: 10 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backText: { fontSize: 13 },
  badge: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    letterSpacing: 0.5,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  input: { fontSize: 17, borderBottomWidth: 1, paddingVertical: 6 },
  feedback: { fontFamily: MONO_FONT, fontSize: 11, paddingVertical: 6 },
  row: {
    height: ROW_HEIGHT,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowLabel: { fontSize: 16, flex: 1, marginRight: 8 },
  rowMeta: { fontFamily: MONO_FONT, fontSize: 10.5 },
  empty: { paddingVertical: 24, fontSize: 13 },
});
