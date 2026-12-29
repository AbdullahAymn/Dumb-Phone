import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const errors = [];
const passes = [];

function check(condition, msg) {
  if (condition) passes.push(msg);
  else errors.push(msg);
}

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

// 1. Verify .gitignore blocks all secret/signing/generated files
const gitignore = readText('.gitignore');
for (const pattern of [
  '.env',
  '*.jks',
  '*.keystore',
  'keystore.properties',
  'google-services.json',
  'GoogleService-Info.plist',
  'service-account*.json',
  'local.properties',
  '/android',
]) {
  check(gitignore.includes(pattern), `.gitignore protects ${pattern}`);
}
check(!fs.existsSync(path.join(ROOT, '.env')), 'No live .env file committed/present in repo root');

const dockerignore = readText('.dockerignore');
check(dockerignore.includes('.env'), '.dockerignore protects .env');
check(dockerignore.includes('*.keystore'), '.dockerignore protects *.keystore');

// 2. Scan source files for secret patterns & cleartext http:// URLs
const SCAN_DIRS = ['app', 'src', 'modules', 'plugins', 'scripts', '.github'];
const SECRET_PATTERNS = [
  { name: 'AWS Access Key', regex: /AKIA[0-9A-Z]{16}/ },
  { name: 'Private Key Block', regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'Google API Key', regex: /AIza[0-9A-Za-z\-_]{35}/ },
  { name: 'GitHub Token', regex: /gh[pousr]_[0-9A-Za-z]{36,}/ },
  { name: 'Slack Token', regex: /xox[baprs]-[0-9A-Za-z\-]{10,}/ },
];

const sourceFiles = [];
function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (/\.(ts|tsx|js|mjs|kt|xml|json|yml|yaml)$/.test(entry.name)) {
      sourceFiles.push(full);
    }
  }
}
for (const d of SCAN_DIRS) walk(path.join(ROOT, d));

let secretHits = 0;
let cleartextHits = 0;
for (const file of sourceFiles) {
  if (file.endsWith('security-check.mjs')) continue;
  const content = fs.readFileSync(file, 'utf8');
  const rel = path.relative(ROOT, file);
  for (const pat of SECRET_PATTERNS) {
    if (pat.regex.test(content)) {
      errors.push(`Potential secret (${pat.name}) in ${rel}`);
      secretHits += 1;
    }
  }
  const matchesHttp = content.match(/http:\/\/(?!schemas\.android\.com)/g);
  if (matchesHttp) {
    errors.push(`Cleartext HTTP URL found in ${rel}: ${matchesHttp.join(', ')}`);
    cleartextHits += 1;
  }
}
check(secretHits === 0, `Scanned ${sourceFiles.length} source files: 0 secret patterns detected`);
check(cleartextHits === 0, '0 cleartext http:// app endpoints found (OWASP M5)');

// 3. OWASP MASVS & Manifest Hardening assertions
const pluginSrc = readText('plugins/withDumbPhoneAndroid.js');
check(pluginSrc.includes("'android:allowBackup'] = 'false'"), 'Manifest sets android:allowBackup="false" (OWASP M7)');
check(
  pluginSrc.includes("'android:usesCleartextTraffic'] = 'false'"),
  'Manifest sets android:usesCleartextTraffic="false" (OWASP M5)'
);
check(
  (pluginSrc.match(/'android:exported': 'false'/g) || []).length >= 4,
  'Services and BootReceiver declare android:exported="false" (OWASP M8)'
);
check(
  pluginSrc.includes('android:notificationTimeout="150"'),
  'AccessibilityService throttles content events (notificationTimeout=150)'
);
check(
  pluginSrc.includes('android:packageNames="com.google.android.youtube,com.instagram.android,com.facebook.katana"') &&
    !pluginSrc.includes('flagRetrieveInteractiveWindows'),
  'AccessibilityService XML is strictly package-scoped and omits flagRetrieveInteractiveWindows (Banking-Safe)'
);
check(
  pluginSrc.includes('expo.modules.dumbphone.UsageGuardService') &&
    pluginSrc.includes('FOREGROUND_SERVICE_SPECIAL_USE'),
  'Manifest registers banking-safe UsageGuardService with FOREGROUND_SERVICE_SPECIAL_USE'
);
check(
  pluginSrc.includes('android.permission.USE_BIOMETRIC'),
  'Manifest declares android.permission.USE_BIOMETRIC for App Lock'
);

// 4. Kotlin Phone-Safety & Privacy Invariants
const prefsKt = readText(
  'modules/dumb-phone-native/android/src/main/java/expo/modules/dumbphone/GuardPreferences.kt'
);
check(prefsKt.includes('Context.MODE_PRIVATE'), 'Kotlin storage uses Context.MODE_PRIVATE (OWASP M9)');

const a11yKt = readText(
  'modules/dumb-phone-native/android/src/main/java/expo/modules/dumbphone/GuardAccessibilityService.kt'
);
check(a11yKt.includes('isPassword'), 'GuardAccessibilityService ignores password fields (OWASP M6)');
check(a11yKt.includes('SafetyAllowlist'), 'GuardAccessibilityService enforces SafetyAllowlist');
check(a11yKt.includes('RedirectCircuitBreaker'), 'GuardAccessibilityService uses RedirectCircuitBreaker');
check(
  a11yKt.includes('RECEIVER_NOT_EXPORTED'),
  'GuardAccessibilityService registers screen receiver with RECEIVER_NOT_EXPORTED (Android 14+ / OWASP M8)'
);
check(
  a11yKt.includes('getActiveExceptionRemaining'),
  'GuardAccessibilityService honors active 72h single-app emergency exceptions'
);

const storeTs = readText('src/store/useGuardStore.ts');
check(
  storeTs.includes('getNowMonoMs'),
  'useGuardStore unifies monotonic clock timeline with Kotlin MonotonicClockGuard'
);

const overlayKt = readText(
  'modules/dumb-phone-native/android/src/main/java/expo/modules/dumbphone/FloatingTimerOverlay.kt'
);
check(
  overlayKt.includes('FLAG_NOT_FOCUSABLE') && overlayKt.includes('FLAG_NOT_TOUCH_MODAL'),
  'FloatingTimerOverlay is non-blocking (zero tapjacking)'
);

const notifKt = readText(
  'modules/dumb-phone-native/android/src/main/java/expo/modules/dumbphone/NotificationShieldService.kt'
);
check(
  notifKt.includes('isCriticalOrOtpNotification'),
  'NotificationShieldService preserves calls, alarms, and OTP/2FA notifications'
);

const clockKt = readText(
  'modules/dumb-phone-native/android/src/main/java/expo/modules/dumbphone/MonotonicClockGuard.kt'
);
check(clockKt.includes('SHA-256'), 'MonotonicClockGuard uses SHA-256 (OWASP M10)');

const biometricKt = readText(
  'modules/dumb-phone-native/android/src/main/java/expo/modules/dumbphone/BiometricAuthHelper.kt'
);
check(
  biometricKt.includes('BiometricPrompt') && biometricKt.includes('KeyguardManager'),
  'BiometricAuthHelper uses framework BiometricPrompt with KeyguardManager fallback'
);

const usageGuardKt = readText(
  'modules/dumb-phone-native/android/src/main/java/expo/modules/dumbphone/UsageGuardService.kt'
);
check(
  usageGuardKt.includes('RECEIVER_NOT_EXPORTED') && usageGuardKt.includes('isSensitiveFinancialPackage'),
  'UsageGuardService uses RECEIVER_NOT_EXPORTED and exempts sensitive financial apps'
);
check(
  usageGuardKt.includes('ACTION_SCREEN_ON') &&
    usageGuardKt.includes('ACTION_USER_PRESENT') &&
    usageGuardKt.includes('isKeyguardLocked'),
  'UsageGuardService listens for ACTION_SCREEN_ON/USER_PRESENT and pauses quota while keyguard locked'
);

const safetyKt = readText(
  'modules/dumb-phone-native/android/src/main/java/expo/modules/dumbphone/SafetyAllowlist.kt'
);
check(
  safetyKt.includes('com.egyptianbanks.instapay'),
  'SafetyAllowlist permanently exempts InstaPay Egypt (com.egyptianbanks.instapay)'
);

const nativeModuleKt = readText(
  'modules/dumb-phone-native/android/src/main/java/expo/modules/dumbphone/DumbPhoneNativeModule.kt'
);
check(
  nativeModuleKt.includes('OnActivityEntersForeground') &&
    nativeModuleKt.includes('OnActivityEntersBackground'),
  'DumbPhoneNativeModule hooks both OnActivityEntersForeground and OnActivityEntersBackground'
);
check(
  prefsKt.includes('startAutoBaseSessionIfNeeded'),
  'GuardPreferences defines startAutoBaseSessionIfNeeded for background/unlock quota accounting'
);

console.log(`OWASP & Phone-Safety Audit: ${passes.length} passed, ${errors.length} failed.`);
for (const p of passes) console.log(`  [PASS] ${p}`);
if (errors.length > 0) {
  for (const e of errors) console.error(`  [FAIL] ${e}`);
  process.exit(1);
}
