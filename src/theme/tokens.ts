import { Platform } from 'react-native';
import type { ThemeMode } from '../engine/types';

export interface ThemeTokens {
  mode: ThemeMode;
  bg: string;
  elevated: string;
  textPrimary: string;
  textSecondary: string;
  textDisabled: string;
  border: string;
  ctaBg: string;
  ctaFg: string;
  amber: string;
  critical: string;
}

export const OLED_TOKENS: ThemeTokens = {
  mode: 'oled',
  bg: '#000000',
  elevated: '#0A0A0A',
  textPrimary: '#F5F5F5',
  textSecondary: '#8A8A8A',
  textDisabled: '#4D4D4D',
  border: '#1F1F1F',
  ctaBg: '#F5F5F5',
  ctaFg: '#000000',
  amber: '#F59E0B',
  critical: '#EF4444',
};

export const EINK_TOKENS: ThemeTokens = {
  mode: 'eink',
  bg: '#F7F6F2',
  elevated: '#ECEAE3',
  textPrimary: '#111111',
  textSecondary: '#57534E',
  textDisabled: '#A8A29E',
  border: '#E5E3DC',
  ctaBg: '#111111',
  ctaFg: '#F7F6F2',
  amber: '#B45309',
  critical: '#B91C1C',
};

export function getThemeTokens(mode: ThemeMode): ThemeTokens {
  return mode === 'eink' ? EINK_TOKENS : OLED_TOKENS;
}

export const MONO_FONT = Platform.select({
  android: 'monospace',
  ios: 'Menlo',
  default: 'monospace',
});
