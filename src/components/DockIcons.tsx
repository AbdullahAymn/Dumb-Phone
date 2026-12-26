import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import type { ThemeTokens } from '../theme/tokens';

interface DockAppButtonProps {
  kind: 'phone' | 'camera';
  iconUri: string | null;
  label: string;
  tokens: ThemeTokens;
  onPress: () => void;
}

function PhoneVectorGlyph({ color }: { color: string }) {
  return (
    <View style={styles.glyphBox}>
      <View style={[styles.phoneBody, { borderColor: color }]}>
        <View style={[styles.phoneSpeaker, { backgroundColor: color }]} />
        <View style={[styles.phoneDot, { backgroundColor: color }]} />
      </View>
    </View>
  );
}

function CameraVectorGlyph({ color }: { color: string }) {
  return (
    <View style={styles.glyphBox}>
      <View style={[styles.camBump, { borderColor: color }]} />
      <View style={[styles.camBody, { borderColor: color }]}>
        <View style={[styles.camLens, { borderColor: color }]} />
      </View>
    </View>
  );
}

export function DockAppButton({ kind, iconUri, label, tokens, onPress }: DockAppButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [
        styles.button,
        {
          borderColor: tokens.border,
          backgroundColor: tokens.elevated,
          opacity: pressed ? 0.65 : 1,
        },
      ]}
    >
      {iconUri ? (
        <Image source={{ uri: iconUri }} style={styles.nativeIcon} resizeMode="contain" />
      ) : kind === 'phone' ? (
        <PhoneVectorGlyph color={tokens.textPrimary} />
      ) : (
        <CameraVectorGlyph color={tokens.textPrimary} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  nativeIcon: {
    width: 34,
    height: 34,
    borderRadius: 8,
  },
  glyphBox: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneBody: {
    width: 14,
    height: 22,
    borderRadius: 3,
    borderWidth: 1.6,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  phoneSpeaker: {
    width: 5,
    height: 1.5,
    borderRadius: 1,
  },
  phoneDot: {
    width: 2.5,
    height: 2.5,
    borderRadius: 2,
  },
  camBump: {
    width: 8,
    height: 3,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
    borderRightWidth: 1.5,
    marginBottom: -1,
  },
  camBody: {
    width: 22,
    height: 15,
    borderRadius: 3,
    borderWidth: 1.6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  camLens: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
});
