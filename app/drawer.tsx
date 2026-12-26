import { useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ScreenContainer } from '../src/components/ScreenContainer';
import {
  evaluateSocialAccess,
  formatMMSS,
  isCriticalSystemPackage,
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
  const [renameDraft, setRenameDraft] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const config = useGuardStore((s) => s.config);
  const runtime = useGuardStore((s) => s.runtime);
  const exceptions = useGuardStore((s) => s.exceptions);
  const upcomingVacation = useGuardStore((s) => s.upcomingVacation);
  const installedApps = useGuardStore((s) => s.installedApps);
  const toggleFavorite = useGuardStore((s) => s.toggleFavorite);
  const toggleHidden = useGuardStore((s) => s.toggleHidden);
  const renameApp = useGuardStore((s) => s.renameApp);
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

      await DumbPhoneService.launchApp(app.packageName);
      setFeedback(`Launched ${getDisplayLabel(app.packageName, app.label)}`);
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
    if (app.profileTag === 'work') return '[W]';
    if (app.packageName === 'com.google.android.youtube' && config.shortsBlockerEnabled) {
      return 'shorts blocked';
    }
    if (config.guardedPackages.includes(app.packageName)) {
      const nowWall = Date.now();
      const nowMono = getNowMonoMs();
      if (isVacationActiveNow(upcomingVacation, nowWall)) return 'break pass';
      if (runtime.cooldownUntilMonoMs !== null && nowMono < runtime.cooldownUntilMonoMs) {
        return `locked · ${formatMMSS(Math.ceil((runtime.cooldownUntilMonoMs - nowMono) / 1000))}`;
      }
      return `${Math.floor(runtime.baseQuotaRemainingSeconds / 60)}m pool`;
    }
    return '';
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
                setSelectedApp(item);
                setRenameDraft(getDisplayLabel(item.packageName, item.label));
              }}
            >
              <Text style={[styles.rowLabel, { color: tokens.textPrimary }]}>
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

      {selectedApp ? (
        <View
          style={[
            styles.sheet,
            { borderColor: tokens.border, backgroundColor: tokens.elevated },
          ]}
        >
          <View style={styles.sheetHead}>
            <Text style={[styles.sheetTitle, { color: tokens.textPrimary }]}>
              {selectedApp.label}
            </Text>
            <Pressable onPress={() => setSelectedApp(null)}>
              <Text style={[styles.backText, { color: tokens.textSecondary }]}>Close</Text>
            </Pressable>
          </View>
          <TextInput
            value={renameDraft}
            onChangeText={setRenameDraft}
            placeholder="Neutral label..."
            placeholderTextColor={tokens.textDisabled}
            style={[
              styles.renameInput,
              { color: tokens.textPrimary, borderColor: tokens.border },
            ]}
          />
          <View style={styles.sheetActions}>
            <Pressable
              style={[styles.actionBtn, { borderColor: tokens.border }]}
              onPress={async () => {
                await renameApp(selectedApp.packageName, renameDraft);
                setSelectedApp(null);
              }}
            >
              <Text style={[styles.actionText, { color: tokens.textPrimary }]}>Save Label</Text>
            </Pressable>
            <Pressable
              style={[styles.actionBtn, { borderColor: tokens.border }]}
              onPress={async () => {
                const res = await toggleFavorite(selectedApp.packageName);
                setFeedback(res.ok ? 'Favorites updated.' : (res.error ?? 'Blocked.'));
                setSelectedApp(null);
              }}
            >
              <Text
                style={[
                  styles.actionText,
                  {
                    color: config.guardedPackages.includes(selectedApp.packageName)
                      ? tokens.amber
                      : tokens.textPrimary,
                  },
                ]}
              >
                {config.guardedPackages.includes(selectedApp.packageName)
                  ? 'Pin Blocked'
                  : config.favoritePackages.includes(selectedApp.packageName)
                    ? 'Unpin'
                    : 'Pin Home'}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.actionBtn, { borderColor: tokens.border }]}
              disabled={isCriticalSystemPackage(selectedApp.packageName)}
              onPress={async () => {
                const res = await toggleHidden(selectedApp.packageName);
                setFeedback(res.ok ? 'App hidden.' : (res.error ?? 'Protected app.'));
                setSelectedApp(null);
              }}
            >
              <Text
                style={[
                  styles.actionText,
                  {
                    color: isCriticalSystemPackage(selectedApp.packageName)
                      ? tokens.textDisabled
                      : tokens.textPrimary,
                  },
                ]}
              >
                {isCriticalSystemPackage(selectedApp.packageName) ? 'Protected' : 'Hide'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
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
  rowLabel: { fontSize: 16 },
  rowMeta: { fontFamily: MONO_FONT, fontSize: 11 },
  empty: { paddingVertical: 24, fontSize: 13 },
  sheet: { borderWidth: 1, padding: 14, gap: 10, marginTop: 8 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { fontSize: 15, fontWeight: '500' },
  renameInput: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14 },
  sheetActions: { flexDirection: 'row', gap: 8 },
  actionBtn: { flex: 1, borderWidth: 1, paddingVertical: 9, alignItems: 'center' },
  actionText: { fontSize: 12, fontWeight: '500' },
});
