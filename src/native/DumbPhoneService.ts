import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import DumbPhoneNative from '../../modules/dumb-phone-native';
import { DEFAULT_SOCIAL_PACKAGES } from '../engine/constants';
import {
  isCriticalOrOtpNotification,
  truncateDigestText,
} from '../engine/safetyAllowlist';
import type {
  AppUsageEntry,
  BiometricAuthResult,
  DigestNotification,
  DockIconsInfo,
  InstalledApp,
  PermissionStatus,
} from '../engine/types';

const FALLBACK_SNAPSHOT_KEY = 'dumb_phone_fallback_snapshot_v1';
const FALLBACK_DIGEST_KEY = 'dumb_phone_fallback_digest_v1';

const FALLBACK_APPS: InstalledApp[] = [
  { packageName: 'com.android.dialer', label: 'Phone', profileTag: 'personal', isSystem: true },
  { packageName: 'com.whatsapp', label: 'WhatsApp', profileTag: 'personal', isSystem: false },
  { packageName: 'com.android.camera', label: 'Camera', profileTag: 'personal', isSystem: true },
  { packageName: 'com.google.android.apps.maps', label: 'Maps', profileTag: 'personal', isSystem: false },
  { packageName: 'com.keep.notes', label: 'Notes', profileTag: 'personal', isSystem: false },
  { packageName: 'com.bank.app', label: 'Bank', profileTag: 'personal', isSystem: false },
  { packageName: 'com.android.settings', label: 'Settings', profileTag: 'personal', isSystem: true },
  { packageName: 'com.google.android.calendar', label: 'Calendar', profileTag: 'personal', isSystem: false },
  { packageName: 'com.android.chrome', label: 'Chrome', profileTag: 'personal', isSystem: false },
  { packageName: 'com.Slack', label: 'Slack', profileTag: 'work', isSystem: false },
  { packageName: 'com.google.android.youtube', label: 'YouTube', profileTag: 'personal', isSystem: false },
  { packageName: 'com.instagram.android', label: 'Instagram', profileTag: 'personal', isSystem: false },
  { packageName: 'com.twitter.android', label: 'X', profileTag: 'personal', isSystem: false },
  { packageName: 'com.facebook.katana', label: 'Facebook', profileTag: 'personal', isSystem: false },
  { packageName: 'com.zhiliaoapp.musically', label: 'TikTok', profileTag: 'personal', isSystem: false },
  { packageName: 'com.snapchat.android', label: 'Snapchat', profileTag: 'personal', isSystem: false },
  { packageName: 'com.reddit.frontpage', label: 'Reddit', profileTag: 'personal', isSystem: false },
];

const FALLBACK_DIGEST_SEED: DigestNotification[] = [
  {
    id: 'seed-1',
    packageName: 'com.instagram.android',
    appLabel: 'Instagram',
    title: 'Omar',
    text: 'Sent a link to check later',
    postedAtWallMs: Date.now() - 25 * 60 * 1000,
  },
  {
    id: 'seed-2',
    packageName: 'com.twitter.android',
    appLabel: 'X',
    title: 'Replies',
    text: '3 replies on your thread',
    postedAtWallMs: Date.now() - 55 * 60 * 1000,
  },
  {
    id: 'seed-3',
    packageName: 'com.facebook.katana',
    appLabel: 'Facebook',
    title: 'Events',
    text: 'Reminder for tonight',
    postedAtWallMs: Date.now() - 2 * 60 * 60 * 1000,
  },
];

let fallbackMemorySnapshot: string | null = null;
let fallbackMemoryDigest: DigestNotification[] = [...FALLBACK_DIGEST_SEED];

function hasNative(): boolean {
  return Platform.OS === 'android' && DumbPhoneNative !== null && DumbPhoneNative !== undefined;
}

export const DumbPhoneService = {
  isNativeAvailable(): boolean {
    return hasNative();
  },

  async getInstalledApps(): Promise<InstalledApp[]> {
    if (hasNative()) {
      try {
        return await DumbPhoneNative!.getInstalledApps();
      } catch {
        return FALLBACK_APPS;
      }
    }
    return [...FALLBACK_APPS].sort((a, b) => a.label.localeCompare(b.label));
  },

  async launchApp(packageName: string, profileTag?: 'personal' | 'work'): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.launchApp(packageName, profileTag ?? null);
    }
    return true;
  },

  async isDeviceSecure(): Promise<boolean> {
    if (hasNative()) {
      try {
        return await DumbPhoneNative!.isDeviceSecure();
      } catch {
        return false;
      }
    }
    return true;
  },

  async authenticateBiometric(packageName: string, label: string): Promise<BiometricAuthResult> {
    if (hasNative()) {
      try {
        return await DumbPhoneNative!.authenticateBiometric(
          packageName,
          `Unlock ${label}`,
          'Verify with fingerprint, face, or device PIN'
        );
      } catch (e) {
        return {
          authenticated: false,
          error: e instanceof Error ? e.message : 'AUTH_ERROR',
        };
      }
    }
    return { authenticated: true, error: null };
  },

  async openDialer(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.openDialer();
    }
    return true;
  },

  async openCamera(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.openCamera();
    }
    return true;
  },

  async getDockIcons(): Promise<DockIconsInfo> {
    if (hasNative()) {
      try {
        return await DumbPhoneNative!.getDockIcons();
      } catch {
        // fall through to crisp geometric vector fallbacks
      }
    }
    return {
      phoneIconUri: null,
      cameraIconUri: null,
      phoneLabel: 'Phone',
      cameraLabel: 'Camera',
    };
  },

  async openSystemSettings(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.openSystemSettings();
    }
    return true;
  },

  async openDefaultHomeSettings(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.openDefaultHomeSettings();
    }
    return true;
  },

  async openHomeSettingsPage(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.openHomeSettingsPage();
    }
    return true;
  },

  async openAppDetailsSettings(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.openAppDetailsSettings();
    }
    return true;
  },

  async openAccessibilitySettings(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.openAccessibilitySettings();
    }
    return true;
  },

  async openUsageAccessSettings(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.openUsageAccessSettings();
    }
    return true;
  },

  async openOverlaySettings(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.openOverlaySettings();
    }
    return true;
  },

  async openNotificationListenerSettings(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.openNotificationListenerSettings();
    }
    return true;
  },

  async openDeveloperOptionsSettings(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.openDeveloperOptionsSettings();
    }
    return true;
  },

  async disableAccessibilityService(): Promise<boolean> {
    if (hasNative()) {
      try {
        return await DumbPhoneNative!.disableAccessibilityService();
      } catch {
        return false;
      }
    }
    return true;
  },

  async syncGuardServices(): Promise<boolean> {
    if (hasNative()) {
      try {
        return await DumbPhoneNative!.syncGuardServices();
      } catch {
        return false;
      }
    }
    return true;
  },

  async requestIgnoreBatteryOptimizations(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.requestIgnoreBatteryOptimizations();
    }
    return true;
  },

  async getPermissionStatus(): Promise<PermissionStatus> {
    if (hasNative()) {
      try {
        return await DumbPhoneNative!.getPermissionStatus();
      } catch {
        // fall through to safe defaults
      }
    }
    return {
      isDefaultHome: false,
      usageStatsGranted: true,
      accessibilityEnabled: false,
      overlayGranted: true,
      notificationListenerGranted: true,
      batteryOptimizationIgnored: false,
      developerOptionsEnabled: false,
      usbDebuggingEnabled: false,
    };
  },

  async getTodayScreenTimeMinutes(dayResetHour: number): Promise<number> {
    if (hasNative()) {
      try {
        return await DumbPhoneNative!.getTodayScreenTimeMinutes(dayResetHour);
      } catch {
        return 0;
      }
    }
    return 82; // 1h 22m preview baseline outside Android native build
  },

  async getTodayUsageBreakdown(
    dayResetHour: number
  ): Promise<{ totalSeconds: number; apps: AppUsageEntry[] }> {
    if (hasNative()) {
      try {
        return await DumbPhoneNative!.getTodayUsageBreakdown(dayResetHour);
      } catch {
        return { totalSeconds: 0, apps: [] };
      }
    }
    const apps: AppUsageEntry[] = [
      { packageName: 'com.whatsapp', label: 'WhatsApp', usedSeconds: 1860 },
      { packageName: 'com.google.android.youtube', label: 'YouTube', usedSeconds: 1440 },
      { packageName: 'com.instagram.android', label: 'Instagram', usedSeconds: 600 },
      { packageName: 'com.twitter.android', label: 'X', usedSeconds: 240 },
      { packageName: 'com.android.chrome', label: 'Chrome', usedSeconds: 780 },
    ];
    return {
      totalSeconds: apps.reduce((acc, a) => acc + a.usedSeconds, 0),
      apps,
    };
  },

  async getBatteryLevel(): Promise<number> {
    if (hasNative()) {
      try {
        return await DumbPhoneNative!.getBatteryLevel();
      } catch {
        return 100;
      }
    }
    return 78;
  },

  async getMonotonicClock(): Promise<{
    wallTimeMs: number;
    elapsedRealtimeMs: number;
    bootCount: number;
    cumulativeElapsedMs: number;
    tamperSuspected: boolean;
  }> {
    if (hasNative()) {
      try {
        return await DumbPhoneNative!.getClockStatus();
      } catch {
        // fall through
      }
    }
    const now = Date.now();
    return {
      wallTimeMs: now,
      elapsedRealtimeMs: now,
      bootCount: 1,
      cumulativeElapsedMs: now,
      tamperSuspected: false,
    };
  },

  async saveSnapshotJson(snapshotJson: string): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.syncSnapshotJson(snapshotJson);
    }
    fallbackMemorySnapshot = snapshotJson;
    try {
      await AsyncStorage.setItem(FALLBACK_SNAPSHOT_KEY, snapshotJson);
    } catch {
      // ignore in headless test environments
    }
    return true;
  },

  async loadSnapshotJson(): Promise<string | null> {
    if (hasNative()) {
      return DumbPhoneNative!.loadSnapshotJson();
    }
    try {
      const saved = await AsyncStorage.getItem(FALLBACK_SNAPSHOT_KEY);
      if (saved) return saved;
    } catch {
      // ignore in headless test environments
    }
    return fallbackMemorySnapshot;
  },

  async getDigestNotifications(): Promise<DigestNotification[]> {
    if (hasNative()) {
      try {
        return await DumbPhoneNative!.getDigestNotifications();
      } catch {
        return [];
      }
    }
    try {
      const raw = await AsyncStorage.getItem(FALLBACK_DIGEST_KEY);
      if (raw) return JSON.parse(raw) as DigestNotification[];
    } catch {
      // fallback to memory
    }
    return fallbackMemoryDigest;
  },

  async simulateIncomingDigest(
    packageName: string,
    title: string,
    text: string
  ): Promise<{ archived: boolean }> {
    if (isCriticalOrOtpNotification({ packageName, title, text })) {
      return { archived: false };
    }
    if (!DEFAULT_SOCIAL_PACKAGES.includes(packageName)) {
      return { archived: false };
    }
    const item: DigestNotification = {
      id: `${packageName}-${Date.now()}`,
      packageName,
      appLabel: packageName.split('.').pop() ?? packageName,
      title: truncateDigestText(title),
      text: truncateDigestText(text),
      postedAtWallMs: Date.now(),
    };
    fallbackMemoryDigest = [item, ...fallbackMemoryDigest].slice(0, 200);
    try {
      await AsyncStorage.setItem(FALLBACK_DIGEST_KEY, JSON.stringify(fallbackMemoryDigest));
    } catch {
      // ignore
    }
    return { archived: true };
  },

  async clearDigestNotifications(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.clearDigestNotifications();
    }
    fallbackMemoryDigest = [];
    try {
      await AsyncStorage.setItem(FALLBACK_DIGEST_KEY, '[]');
    } catch {
      // ignore
    }
    return true;
  },

  async wipeAllData(): Promise<boolean> {
    if (hasNative()) {
      return DumbPhoneNative!.wipeAllData();
    }
    fallbackMemorySnapshot = null;
    fallbackMemoryDigest = [];
    try {
      await AsyncStorage.multiRemove([FALLBACK_SNAPSHOT_KEY, FALLBACK_DIGEST_KEY]);
    } catch {
      // ignore
    }
    return true;
  },
};
