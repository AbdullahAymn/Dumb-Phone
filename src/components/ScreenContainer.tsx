import React, { type ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ThemeTokens } from '../theme/tokens';

interface ScreenContainerProps {
  tokens: ThemeTokens;
  children: ReactNode;
  style?: ViewStyle;
}

export function ScreenContainer({ tokens, children, style }: ScreenContainerProps) {
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: tokens.bg }]}>
      <View style={[styles.inner, style]}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  inner: { flex: 1, paddingHorizontal: 24, paddingTop: 12, paddingBottom: 16 },
});
