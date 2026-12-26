import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScreenContainer } from '../../src/components/ScreenContainer';
import { useGuardStore } from '../../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../../src/theme/tokens';

function formatTime(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function DigestScreen() {
  const router = useRouter();
  const config = useGuardStore((s) => s.config);
  const digest = useGuardStore((s) => s.digest);
  const clearDigest = useGuardStore((s) => s.clearDigest);
  const tokens = getThemeTokens(config.theme);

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
  sub: { fontSize: 12.5, lineHeight: 18, marginTop: 6, marginBottom: 14 },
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
