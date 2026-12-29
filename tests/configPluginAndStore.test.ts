import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../src/engine';
import { DumbPhoneService } from '../src/native/DumbPhoneService';
import { useGuardStore } from '../src/store/useGuardStore';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const plugin = require('../plugins/withDumbPhoneAndroid.js');

describe('Expo Config Plugin & Guard Store integration', () => {
  it('hardens AndroidManifest with HOME intent, allowBackup=false, usesCleartextTraffic=false, and exported=false', () => {
    const manifest: any = {
      manifest: {
        $: {},
        'uses-permission': [],
        application: [
          {
            $: {},
            activity: [{ $: { 'android:name': '.MainActivity' }, 'intent-filter': [] }],
          },
        ],
      },
    };

    const result = plugin.applyDumbPhoneManifest(manifest);
    const app = result.manifest.application[0];
    expect(app.$['android:allowBackup']).toBe('false');
    expect(app.$['android:usesCleartextTraffic']).toBe('false');

    const mainAct = app.activity[0];
    expect(mainAct.$['android:launchMode']).toBe('singleTask');
    const hasHome = mainAct['intent-filter'].some((f: any) =>
      f.category?.some((c: any) => c.$['android:name'] === 'android.intent.category.HOME')
    );
    expect(hasHome).toBe(true);

    for (const svc of app.service) {
      expect(svc.$['android:exported']).toBe('false');
    }
    for (const rcv of app.receiver) {
      expect(rcv.$['android:exported']).toBe('false');
    }

    const xml: string = plugin.buildAccessibilityServiceXml();
    expect(xml).toContain('android:notificationTimeout="150"');
    expect(xml).toContain('typeWindowStateChanged|typeWindowContentChanged');
    expect(xml).toContain(
      'android:packageNames="com.google.android.youtube,com.instagram.android,com.facebook.katana"'
    );
    expect(xml).not.toContain('flagRetrieveInteractiveWindows');
    expect(plugin.REQUIRED_PERMISSIONS.some((p: any) => p.name === 'android.permission.USE_BIOMETRIC')).toBe(true);
    expect(plugin.REQUIRED_PERMISSIONS.some((p: any) => p.name === 'android.permission.FOREGROUND_SERVICE_SPECIAL_USE')).toBe(true);
  });

  beforeEach(async () => {
    await useGuardStore.getState().wipeAllData();
    await useGuardStore.getState().hydrate();
  });

  it('runs full store lifecycle: pins guarded app, locks app safely, toggles shield instantly, books 7d vacation', async () => {
    const store = useGuardStore.getState();
    const favAllowed = await store.toggleFavorite('com.instagram.android');
    expect(favAllowed.ok).toBe(true);
    expect(useGuardStore.getState().config.favoritePackages).toContain('com.instagram.android');

    const protectSys = await store.addGuardedApp('com.android.dialer');
    expect(protectSys.ok).toBe(false);

    const lockSys = await store.toggleLockedApp('com.android.dialer', 'Phone');
    expect(lockSys.ok).toBe(false);

    const lockSocial = await store.toggleLockedApp('com.instagram.android', 'Instagram');
    expect(lockSocial.ok).toBe(true);
    expect(lockSocial.locked).toBe(true);
    expect(useGuardStore.getState().config.lockedPackages).toContain('com.instagram.android');

    await store.setNotificationShield(false);
    expect(useGuardStore.getState().config.notificationShieldEnabled).toBe(false);
    expect(useGuardStore.getState().pendingRelaxations).toHaveLength(0);
    await store.setNotificationShield(true);
    expect(useGuardStore.getState().config.notificationShieldEnabled).toBe(true);

    const relax = await store.updateRule('baseQuotaSeconds', 1800, 1_000_000);
    expect(relax.appliedImmediately).toBe(false);
    expect(useGuardStore.getState().pendingRelaxations).toHaveLength(1);

    await useGuardStore.getState().cancelRelaxation('baseQuotaSeconds');
    expect(useGuardStore.getState().pendingRelaxations).toHaveLength(0);

    const now = Date.now();
    const vac = await useGuardStore.getState().bookVacation(now + 49 * 3_600_000, 168, now, now);
    expect(vac.ok).toBe(true);
    expect(useGuardStore.getState().upcomingVacation?.durationHours).toBe(168);

    const shortened = await useGuardStore.getState().shortenVacation(24);
    expect(shortened.ok).toBe(true);
    expect(useGuardStore.getState().upcomingVacation?.durationHours).toBe(144);
  });

  it('syncs native runtime decrements during refreshDeviceState and startSessionFromGate (prevents 14:44 reset)', async () => {
    const current = useGuardStore.getState();
    const nativeUpdated = {
      config: current.config,
      runtime: {
        ...current.runtime,
        baseQuotaRemainingSeconds: 615,
      },
      exceptions: {},
      upcomingVacation: null,
      lastCompletedVacationEndWallMs: null,
      pendingRelaxations: [],
      clockAnchor: current.clockAnchor,
      clockTamperSuspected: false,
    };
    const spy = vi
      .spyOn(DumbPhoneService, 'loadSnapshotJson')
      .mockResolvedValue(JSON.stringify(nativeUpdated));

    await useGuardStore.getState().refreshDeviceState();
    expect(useGuardStore.getState().runtime.baseQuotaRemainingSeconds).toBe(615);

    const started = await useGuardStore
      .getState()
      .startSessionFromGate('com.instagram.android', 'base', 'message');
    expect(started.opened).toBe(true);
    expect(useGuardStore.getState().runtime.activeSession?.remainingSeconds).toBe(615);

    spy.mockRestore();
  });

  it('persists hasSeenOnboarding across re-hydration so setup prompt runs only once', async () => {
    expect(useGuardStore.getState().config.hasSeenOnboarding).toBe(false);
    await useGuardStore.getState().markOnboardingSeen();
    expect(useGuardStore.getState().config.hasSeenOnboarding).toBe(true);

    await useGuardStore.getState().hydrate();
    expect(useGuardStore.getState().config.hasSeenOnboarding).toBe(true);
  });

  it('defaults bankingSafeMode ON and permanently exempts InstaPay from guarding', async () => {
    expect(DEFAULT_CONFIG.bankingSafeMode).toBe(true);
    expect(useGuardStore.getState().config.bankingSafeMode).toBe(true);

    const guardInstaPay = await useGuardStore
      .getState()
      .addGuardedApp('com.egyptianbanks.instapay');
    expect(guardInstaPay.ok).toBe(false);

    const removeBuiltIn = await useGuardStore
      .getState()
      .toggleSensitiveApp('com.egyptianbanks.instapay');
    expect(removeBuiltIn.ok).toBe(false);
    expect(removeBuiltIn.sensitive).toBe(true);

    const toggleCustom = await useGuardStore.getState().toggleSensitiveApp('com.bank.app');
    expect(toggleCustom.ok).toBe(true);
    expect(toggleCustom.sensitive).toBe(true);
    expect(useGuardStore.getState().config.sensitivePackages).toContain('com.bank.app');

    await useGuardStore.getState().setBankingSafeMode(false);
    expect(useGuardStore.getState().config.bankingSafeMode).toBe(false);
    await useGuardStore.getState().setBankingSafeMode(true);
    expect(useGuardStore.getState().config.bankingSafeMode).toBe(true);
  });

  it('aligns JS store monotonic timestamps to native boot-uptime timeline', async () => {
    const bootMono = 5_000_000;
    const spy = vi.spyOn(DumbPhoneService, 'getMonotonicClock').mockResolvedValue({
      wallTimeMs: Date.now(),
      elapsedRealtimeMs: bootMono,
      bootCount: 42,
      cumulativeElapsedMs: bootMono,
      tamperSuspected: false,
    });

    await useGuardStore.getState().wipeAllData();
    await useGuardStore.getState().hydrate();

    const alignedNow = useGuardStore.getState().getNowMonoMs();
    expect(alignedNow).toBeGreaterThanOrEqual(bootMono - 500);
    expect(alignedNow).toBeLessThan(bootMono + 5_000);

    await useGuardStore.getState().forceHardClose('com.instagram.android');
    const cdUntil = useGuardStore.getState().runtime.cooldownUntilMonoMs ?? 0;
    expect(cdUntil - alignedNow).toBeGreaterThanOrEqual(1_199_000);
    expect(cdUntil - alignedNow).toBeLessThanOrEqual(1_205_000);

    await useGuardStore.getState().requestEmergencyException('com.instagram.android', 'Work urgent');
    const exc = useGuardStore.getState().exceptions['com.instagram.android'];
    expect(exc?.activatedAtMonoMs).toBeGreaterThanOrEqual(bootMono - 500);
    expect(exc?.activatedAtMonoMs).toBeLessThan(bootMono + 5_000);

    await useGuardStore.getState().updateRule('baseQuotaSeconds', 1800);
    const pending = useGuardStore.getState().pendingRelaxations[0];
    expect(pending?.activatesAtMonoMs ?? 0).toBeGreaterThanOrEqual(bootMono + 86_399_000);
    expect(pending?.activatesAtMonoMs ?? 0).toBeLessThan(bootMono + 86_405_000);

    spy.mockRestore();
  });

  it('starts with empty favorites, prunes uninstalled ghost packages, and supports add/move/remove/clear', async () => {
    expect(DEFAULT_CONFIG.favoritePackages).toEqual([]);

    // Inject a legacy v0.2.0 snapshot containing uninstalled ghost apps + a real installed app
    const current = useGuardStore.getState();
    const legacySnapshot = {
      config: {
        ...current.config,
        favoritePackages: ['com.ghost.notes', 'com.whatsapp', 'com.fake.missing'],
      },
      runtime: current.runtime,
      exceptions: {},
      upcomingVacation: null,
      lastCompletedVacationEndWallMs: null,
      pendingRelaxations: [],
      clockAnchor: current.clockAnchor,
      clockTamperSuspected: false,
    };
    await DumbPhoneService.saveSnapshotJson(JSON.stringify(legacySnapshot));
    await useGuardStore.getState().hydrate();
    expect(useGuardStore.getState().config.favoritePackages).toEqual(['com.whatsapp']);

    // Add, reorder, remove, clear
    await useGuardStore.getState().toggleFavorite('com.google.android.apps.maps');
    await useGuardStore.getState().moveFavorite('com.google.android.apps.maps', 'up');
    expect(useGuardStore.getState().config.favoritePackages).toEqual([
      'com.google.android.apps.maps',
      'com.whatsapp',
    ]);

    await useGuardStore.getState().removeFavorite('com.whatsapp');
    expect(useGuardStore.getState().config.favoritePackages).toEqual([
      'com.google.android.apps.maps',
    ]);

    await useGuardStore.getState().clearFavorites();
    expect(useGuardStore.getState().config.favoritePackages).toEqual([]);
  });
});
