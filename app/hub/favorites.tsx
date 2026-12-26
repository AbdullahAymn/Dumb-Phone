import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ScreenContainer } from '../../src/components/ScreenContainer';
import { MAX_FAVORITES } from '../../src/engine';
import { useGuardStore } from '../../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../../src/theme/tokens';

export default function CustomizeFavoritesScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const config = useGuardStore((s) => s.config);
  const installedApps = useGuardStore((s) => s.installedApps);
  const toggleFavorite = useGuardStore((s) => s.toggleFavorite);
  const removeFavorite = useGuardStore((s) => s.removeFavorite);
  const moveFavorite = useGuardStore((s) => s.moveFavorite);
  const clearFavorites = useGuardStore((s) => s.clearFavorites);
  const getDisplayLabel = useGuardStore((s) => s.getDisplayLabel);
  const tokens = getThemeTokens(config.theme);

  const pinned = useMemo(() => {
    return config.favoritePackages.map((pkg) => {
      const found = installedApps.find((a) => a.packageName === pkg);
      return {
        packageName: pkg,
        label: getDisplayLabel(pkg, found?.label ?? pkg.split('.').pop() ?? pkg),
      };
    });
  }, [config.favoritePackages, installedApps, getDisplayLabel]);

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return installedApps
      .filter((app) => !config.guardedPackages.includes(app.packageName))
      .map((app) => ({ ...app, displayLabel: getDisplayLabel(app.packageName, app.label) }))
      .filter((app) => {
        if (!q) return true;
        return (
          app.displayLabel.toLowerCase().includes(q) ||
          app.label.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.displayLabel.localeCompare(b.displayLabel));
  }, [installedApps, config.guardedPackages, query, getDisplayLabel]);

  return (
    <ScreenContainer tokens={tokens}>
      <Pressable onPress={() => router.back()} hitSlop={10}>
        <Text style={[styles.back, { color: tokens.textSecondary }]}>← Back</Text>
      </Pressable>
      <Text style={[styles.title, { color: tokens.textPrimary }]}>Customize Home Screen</Text>
      <Text style={[styles.sub, { color: tokens.textSecondary }]}>
        Pin up to {MAX_FAVORITES} essential apps on your Home Screen. Phone and Camera stay fixed in
        the bottom dock. Social media apps cannot be pinned.
      </Text>

      {feedback ? <Text style={[styles.feedback, { color: tokens.amber }]}>{feedback}</Text> : null}

      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.secLabel, { color: tokens.textSecondary }]}>
            ON HOME SCREEN ({pinned.length} / {MAX_FAVORITES})
          </Text>
          {pinned.length > 0 ? (
            <Pressable
              onPress={async () => {
                await clearFavorites();
                setFeedback('Home Screen Favorites cleared.');
              }}
            >
              <Text style={[styles.clearText, { color: tokens.critical }]}>Clear All</Text>
            </Pressable>
          ) : null}
        </View>

        {pinned.length === 0 ? (
          <View style={[styles.emptyCard, { borderColor: tokens.border }]}>
            <Text style={{ color: tokens.textSecondary, fontSize: 12.5 }}>
              No favorites pinned yet. Pick apps below to add them.
            </Text>
          </View>
        ) : (
          pinned.map((item, idx) => (
            <View
              key={item.packageName}
              style={[styles.pinnedRow, { borderColor: tokens.border, backgroundColor: tokens.elevated }]}
            >
              <Text style={[styles.pinnedName, { color: tokens.textPrimary }]}>{item.label}</Text>
              <View style={styles.controls}>
                <Pressable
                  disabled={idx === 0}
                  onPress={() => void moveFavorite(item.packageName, 'up')}
                  style={[styles.miniBtn, { borderColor: tokens.border, opacity: idx === 0 ? 0.35 : 1 }]}
                >
                  <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT }}>↑</Text>
                </Pressable>
                <Pressable
                  disabled={idx === pinned.length - 1}
                  onPress={() => void moveFavorite(item.packageName, 'down')}
                  style={[
                    styles.miniBtn,
                    { borderColor: tokens.border, opacity: idx === pinned.length - 1 ? 0.35 : 1 },
                  ]}
                >
                  <Text style={{ color: tokens.textPrimary, fontFamily: MONO_FONT }}>↓</Text>
                </Pressable>
                <Pressable
                  onPress={async () => {
                    await removeFavorite(item.packageName);
                    setFeedback(`Removed ${item.label}.`);
                  }}
                  style={[styles.miniBtn, { borderColor: tokens.critical }]}
                >
                  <Text style={{ color: tokens.critical, fontFamily: MONO_FONT }}>✕</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}

        <Text style={[styles.secLabel, { color: tokens.textSecondary, marginTop: 18 }]}>
          ADD INSTALLED APPS
        </Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search apps to add..."
          placeholderTextColor={tokens.textDisabled}
          style={[
            styles.input,
            { color: tokens.textPrimary, borderColor: tokens.border },
          ]}
        />

        {candidates.map((app) => {
          const isPinned = config.favoritePackages.includes(app.packageName);
          return (
            <Pressable
              key={`${app.packageName}-${app.profileTag ?? 'p'}`}
              style={[styles.addRow, { borderBottomColor: tokens.border }]}
              onPress={async () => {
                const res = await toggleFavorite(app.packageName);
                setFeedback(
                  res.ok
                    ? isPinned
                      ? `Removed ${app.displayLabel}.`
                      : `Added ${app.displayLabel} to Home Screen.`
                    : (res.error ?? 'Cannot pin this app.')
                );
              }}
            >
              <Text style={[styles.addName, { color: tokens.textPrimary }]}>
                {app.displayLabel}
                {app.profileTag === 'work' ? ' [W]' : ''}
              </Text>
              <Text
                style={[
                  styles.addMeta,
                  { color: isPinned ? tokens.textSecondary : tokens.textPrimary },
                ]}
              >
                {isPinned ? 'Added ✓' : '+ Add'}
              </Text>
            </Pressable>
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
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  secLabel: { fontFamily: MONO_FONT, fontSize: 10, letterSpacing: 0.7 },
  clearText: { fontFamily: MONO_FONT, fontSize: 11 },
  emptyCard: { borderWidth: 1, borderStyle: 'dashed', padding: 14, marginBottom: 8 },
  pinnedRow: {
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 7,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pinnedName: { fontSize: 15, flex: 1 },
  controls: { flexDirection: 'row', gap: 6 },
  miniBtn: {
    borderWidth: 1,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    marginTop: 8,
    marginBottom: 8,
  },
  addRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  addName: { fontSize: 15, flex: 1 },
  addMeta: { fontFamily: MONO_FONT, fontSize: 11.5 },
});
