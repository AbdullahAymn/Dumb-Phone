import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { ThemeTokens } from '../theme/tokens';

interface HairlineProgressBarProps {
  percent: number;
  color: string;
  tokens: ThemeTokens;
}

export function HairlineProgressBar({ percent, color, tokens }: HairlineProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <View style={[styles.track, { backgroundColor: tokens.border }]}>
      <View style={[styles.fill, { width: `${clamped}%`, backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { width: '100%', height: 2, overflow: 'hidden' },
  fill: { height: 2 },
});
