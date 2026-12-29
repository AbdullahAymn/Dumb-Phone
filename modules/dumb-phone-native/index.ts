import { requireOptionalNativeModule } from 'expo-modules-core';

export interface NativeInstalledApp {
  packageName: string;
  label: string;
  componentName?: string;
  profileTag: 'personal' | 'work';
  isSystem: boolean;
}

export interface NativePermissionStatus {
  isDefaultHome: boolean;
  usageStatsGranted: boolean;
  accessibilityEnabled: boolean;
  overlayGranted: boolean;
  notificationListenerGranted: boolean;
  batteryOptimizationIgnored: boolean;
  developerOptionsEnabled?: boolean;
  usbDebuggingEnabled?: boolean;
}

export interface NativeDigestItem {
  id: string;
  packageName: string;
  appLabel: string;
  title: string;
  text: string;
  postedAtWallMs: number;
}

export interface NativeClockStatus {
  wallTimeMs: number;
  elapsedRealtimeMs: number;
  bootCount: number;
  cumulativeElapsedMs: number;
  tamperSuspected: boolean;
}

export interface NativeAppUsageEntry {
  packageName: string;
  label: string;
  usedSeconds: number;
}

export interface NativeUsageBreakdown {
  totalSeconds: number;
  apps: NativeAppUsageEntry[];
}

export interface NativeDockIcons {
  phoneIconUri: string | null;
  cameraIconUri: string | null;
  phoneLabel: string;
  cameraLabel: string;
}

export interface NativeBiometricAuthResult {
  authenticated: boolean;
  error?: string | null;
}

export interface DumbPhoneNativeInterface {
  getInstalledApps(): Promise<NativeInstalledApp[]>;
  launchApp(packageName: string, profileTag?: string | null): Promise<boolean>;
  isDeviceSecure(): Promise<boolean>;
  authenticateBiometric(
    packageName: string,
    title: string,
    subtitle: string
  ): Promise<NativeBiometricAuthResult>;
  openDialer(): Promise<boolean>;
  openCamera(): Promise<boolean>;
  getDockIcons(): Promise<NativeDockIcons>;
  openSystemSettings(): Promise<boolean>;
  openDefaultHomeSettings(): Promise<boolean>;
  openHomeSettingsPage(): Promise<boolean>;
  openAppDetailsSettings(): Promise<boolean>;
  openAccessibilitySettings(): Promise<boolean>;
  openUsageAccessSettings(): Promise<boolean>;
  openOverlaySettings(): Promise<boolean>;
  openNotificationListenerSettings(): Promise<boolean>;
  openDeveloperOptionsSettings(): Promise<boolean>;
  disableAccessibilityService(): Promise<boolean>;
  syncGuardServices(): Promise<boolean>;
  requestIgnoreBatteryOptimizations(): Promise<boolean>;
  getPermissionStatus(): Promise<NativePermissionStatus>;
  getTodayScreenTimeMinutes(dayResetHour: number): Promise<number>;
  getTodayUsageBreakdown(dayResetHour: number): Promise<NativeUsageBreakdown>;
  getBatteryLevel(): Promise<number>;
  getClockStatus(): Promise<NativeClockStatus>;
  syncSnapshotJson(snapshotJson: string): Promise<boolean>;
  loadSnapshotJson(): Promise<string | null>;
  getDigestNotifications(): Promise<NativeDigestItem[]>;
  clearDigestNotifications(): Promise<boolean>;
  wipeAllData(): Promise<boolean>;
}

const nativeModule = requireOptionalNativeModule<DumbPhoneNativeInterface>('DumbPhoneNative');

export default nativeModule;
