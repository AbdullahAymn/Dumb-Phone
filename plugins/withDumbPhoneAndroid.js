const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withStringsXml, withDangerousMod } = require('@expo/config-plugins');

const REQUIRED_PERMISSIONS = [
  { name: 'android.permission.QUERY_ALL_PACKAGES' },
  { name: 'android.permission.PACKAGE_USAGE_STATS', toolsIgnore: 'ProtectedPermissions' },
  { name: 'android.permission.SYSTEM_ALERT_WINDOW' },
  { name: 'android.permission.RECEIVE_BOOT_COMPLETED' },
  { name: 'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS' },
  { name: 'android.permission.USE_BIOMETRIC' },
  { name: 'android.permission.FOREGROUND_SERVICE' },
  { name: 'android.permission.FOREGROUND_SERVICE_SPECIAL_USE' },
];

const A11Y_SERVICE_NAME = 'expo.modules.dumbphone.GuardAccessibilityService';
const USAGE_GUARD_SERVICE_NAME = 'expo.modules.dumbphone.UsageGuardService';
const NOTIF_SERVICE_NAME = 'expo.modules.dumbphone.NotificationShieldService';
const BOOT_RECEIVER_NAME = 'expo.modules.dumbphone.BootReceiver';

function buildAccessibilityServiceXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged|typeWindowContentChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault|flagReportViewIds"
    android:canRetrieveWindowContent="true"
    android:description="@string/accessibility_service_description"
    android:notificationTimeout="150"
    android:packageNames="com.google.android.youtube,com.instagram.android,com.facebook.katana"
    android:settingsActivity="com.abdullahaymn.dumbphone.MainActivity" />
`;
}

function ensurePermission(manifestRoot, entry) {
  if (!Array.isArray(manifestRoot['uses-permission'])) {
    manifestRoot['uses-permission'] = [];
  }
  const existing = manifestRoot['uses-permission'].find(
    (p) => p && p.$ && p.$['android:name'] === entry.name
  );
  if (!existing) {
    const attrs = { 'android:name': entry.name };
    if (entry.toolsIgnore) {
      attrs['tools:ignore'] = entry.toolsIgnore;
    }
    manifestRoot['uses-permission'].push({ $: attrs });
  } else if (entry.toolsIgnore && !existing.$['tools:ignore']) {
    existing.$['tools:ignore'] = entry.toolsIgnore;
  }
}

function ensureCategory(intentFilter, categoryName) {
  if (!Array.isArray(intentFilter.category)) {
    intentFilter.category = [];
  }
  const exists = intentFilter.category.some((c) => c && c.$ && c.$['android:name'] === categoryName);
  if (!exists) {
    intentFilter.category.push({ $: { 'android:name': categoryName } });
  }
}

function ensureAction(intentFilter, actionName) {
  if (!Array.isArray(intentFilter.action)) {
    intentFilter.action = [];
  }
  const exists = intentFilter.action.some((a) => a && a.$ && a.$['android:name'] === actionName);
  if (!exists) {
    intentFilter.action.push({ $: { 'android:name': actionName } });
  }
}

function applyDumbPhoneManifest(androidManifest) {
  const manifestRoot = androidManifest.manifest;
  manifestRoot.$ = manifestRoot.$ || {};
  if (!manifestRoot.$['xmlns:tools']) {
    manifestRoot.$['xmlns:tools'] = 'http://schemas.android.com/tools';
  }

  for (const perm of REQUIRED_PERMISSIONS) {
    ensurePermission(manifestRoot, perm);
  }

  const app = manifestRoot.application && manifestRoot.application[0];
  if (!app) {
    throw new Error('withDumbPhoneAndroid: Missing <application> node in AndroidManifest.xml');
  }
  app.$ = app.$ || {};
  // OWASP M7 / M5 hardening
  app.$['android:allowBackup'] = 'false';
  app.$['android:usesCleartextTraffic'] = 'false';

  app.activity = app.activity || [];
  const mainActivity =
    app.activity.find((a) => a && a.$ && a.$['android:name'] === '.MainActivity') || app.activity[0];

  if (mainActivity) {
    mainActivity.$ = mainActivity.$ || {};
    mainActivity.$['android:launchMode'] = 'singleTask';
    mainActivity.$['android:clearTaskOnLaunch'] = 'true';
    mainActivity.$['android:stateNotNeeded'] = 'true';
    mainActivity['intent-filter'] = mainActivity['intent-filter'] || [];

    // Ensure HOME + DEFAULT launcher intent-filter
    let homeFilter = mainActivity['intent-filter'].find(
      (f) =>
        Array.isArray(f.category) &&
        f.category.some((c) => c.$ && c.$['android:name'] === 'android.intent.category.HOME')
    );
    if (!homeFilter) {
      homeFilter = { action: [], category: [] };
      mainActivity['intent-filter'].push(homeFilter);
    }
    ensureAction(homeFilter, 'android.intent.action.MAIN');
    ensureCategory(homeFilter, 'android.intent.category.HOME');
    ensureCategory(homeFilter, 'android.intent.category.DEFAULT');

    // Ensure dumbphone:// deep-link intent-filter
    let deepLinkFilter = mainActivity['intent-filter'].find(
      (f) => Array.isArray(f.data) && f.data.some((d) => d.$ && d.$['android:scheme'] === 'dumbphone')
    );
    if (!deepLinkFilter) {
      deepLinkFilter = {
        action: [],
        category: [],
        data: [{ $: { 'android:scheme': 'dumbphone' } }],
      };
      mainActivity['intent-filter'].push(deepLinkFilter);
    }
    ensureAction(deepLinkFilter, 'android.intent.action.VIEW');
    ensureCategory(deepLinkFilter, 'android.intent.category.DEFAULT');
    ensureCategory(deepLinkFilter, 'android.intent.category.BROWSABLE');
  }

  // Register Services (OWASP M8: explicit exported=false + BIND_* permissions)
  app.service = app.service || [];
  if (!app.service.some((s) => s && s.$ && s.$['android:name'] === A11Y_SERVICE_NAME)) {
    app.service.push({
      $: {
        'android:name': A11Y_SERVICE_NAME,
        'android:exported': 'false',
        'android:label': '@string/app_name',
        'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
      },
      'intent-filter': [
        {
          action: [{ $: { 'android:name': 'android.accessibilityservice.AccessibilityService' } }],
        },
      ],
      'meta-data': [
        {
          $: {
            'android:name': 'android.accessibilityservice',
            'android:resource': '@xml/accessibility_service_config',
          },
        },
      ],
    });
  }

  if (!app.service.some((s) => s && s.$ && s.$['android:name'] === USAGE_GUARD_SERVICE_NAME)) {
    app.service.push({
      $: {
        'android:name': USAGE_GUARD_SERVICE_NAME,
        'android:exported': 'false',
        'android:foregroundServiceType': 'specialUse',
      },
      property: [
        {
          $: {
            'android:name': 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE',
            'android:value': 'screen_time_quota_enforcement',
          },
        },
      ],
    });
  }

  if (!app.service.some((s) => s && s.$ && s.$['android:name'] === NOTIF_SERVICE_NAME)) {
    app.service.push({
      $: {
        'android:name': NOTIF_SERVICE_NAME,
        'android:exported': 'false',
        'android:label': '@string/app_name',
        'android:permission': 'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE',
      },
      'intent-filter': [
        {
          action: [
            { $: { 'android:name': 'android.service.notification.NotificationListenerService' } },
          ],
        },
      ],
    });
  }

  // Register Boot / Clock-change Receiver (exported=false)
  app.receiver = app.receiver || [];
  if (!app.receiver.some((r) => r && r.$ && r.$['android:name'] === BOOT_RECEIVER_NAME)) {
    app.receiver.push({
      $: {
        'android:name': BOOT_RECEIVER_NAME,
        'android:enabled': 'true',
        'android:exported': 'false',
        'android:directBootAware': 'true',
      },
      'intent-filter': [
        {
          action: [
            { $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } },
            { $: { 'android:name': 'android.intent.action.LOCKED_BOOT_COMPLETED' } },
            { $: { 'android:name': 'android.intent.action.MY_PACKAGE_REPLACED' } },
            { $: { 'android:name': 'android.intent.action.TIME_SET' } },
            { $: { 'android:name': 'android.intent.action.TIMEZONE_CHANGED' } },
          ],
        },
      ],
    });
  }

  return androidManifest;
}

function withDumbPhoneAndroid(config) {
  config = withAndroidManifest(config, (modConfig) => {
    modConfig.modResults = applyDumbPhoneManifest(modConfig.modResults);
    return modConfig;
  });

  config = withStringsXml(config, (modConfig) => {
    const strings = modConfig.modResults.resources.string || [];
    const descName = 'accessibility_service_description';
    const descVal =
      'Monitors foreground apps on-device to enforce your personal social media time limits, cooldowns, and short-form video blocker. Zero data leaves your phone. Password fields are ignored.';
    const existing = strings.find((s) => s.$ && s.$.name === descName);
    if (existing) {
      existing._ = descVal;
    } else {
      strings.push({ $: { name: descName }, _: descVal });
    }
    modConfig.modResults.resources.string = strings;
    return modConfig;
  });

  config = withDangerousMod(config, [
    'android',
    (modConfig) => {
      const xmlDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'xml'
      );
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.writeFileSync(
        path.join(xmlDir, 'accessibility_service_config.xml'),
        buildAccessibilityServiceXml(),
        'utf8'
      );
      return modConfig;
    },
  ]);

  return config;
}

withDumbPhoneAndroid.applyDumbPhoneManifest = applyDumbPhoneManifest;
withDumbPhoneAndroid.buildAccessibilityServiceXml = buildAccessibilityServiceXml;
withDumbPhoneAndroid.REQUIRED_PERMISSIONS = REQUIRED_PERMISSIONS;
module.exports = withDumbPhoneAndroid;
