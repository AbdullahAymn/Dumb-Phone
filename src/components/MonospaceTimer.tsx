import React from 'react';
import { StyleSheet, Text, type TextStyle } from 'react-native';
import { MONO_FONT } from '../theme/tokens';

interface MonospaceTimerProps {
  value: string;
  color: string;
  size?: number;
  style?: TextStyle;
}

export function MonospaceTimer({ value, color, size = 44, style }: MonospaceTimerProps) {
  return (
    <Text
      style={[
        styles.base,
        { color, fontSize: size, lineHeight: size + 4 },
        style,
      ]}
    >
      {value}
    </Text>
  );
}

const styles = StyleSheet.create({
  base: {
    fontFamily: MONO_FONT,
    fontWeight: '300',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
  },
});
