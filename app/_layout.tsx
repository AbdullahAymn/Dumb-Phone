import * as Linking from 'expo-linking';
import { Stack, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SafeLauncherErrorBoundary } from '../src/components/SafeLauncherErrorBoundary';
import { validateDeepLinkUrl } from '../src/engine/deepLinkValidator';
import { DumbPhoneService } from '../src/native/DumbPhoneService';
import { useGuardStore } from '../src/store/useGuardStore';
import { getThemeTokens } from '../src/theme/tokens';

function RootNavigation() {
  const router = useRouter();
  const pathname = usePathname();
  const hydrate = useGuardStore((s) => s.hydrate);
  const hydrated = useGuardStore((s) => s.hydrated);
  const hasSeenOnboarding = useGuardStore((s) => s.config.hasSeenOnboarding);
  const markOnboardingSeen = useGuardStore((s) => s.markOnboardingSeen);
  const theme = useGuardStore((s) => s.config.theme);
  const tokens = getThemeTokens(theme);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (
      hydrated &&
      DumbPhoneService.isNativeAvailable() &&
      !hasSeenOnboarding &&
      pathname === '/'
    ) {
      void markOnboardingSeen();
      router.replace('/onboarding');
    }
  }, [hydrated, hasSeenOnboarding, pathname, markOnboardingSeen, router]);

  useEffect(() => {
    const handleUrl = (url: string | null) => {
      if (!url) return;
      const validated = validateDeepLinkUrl(url);
      if (!validated) return; // OWASP M4: silently drop malformed/injected deep links
      if (validated.route === 'unlock') {
        router.push({
          pathname: '/unlock',
          params: { pkg: validated.pkg },
        });
      } else if (validated.route === 'gate') {
        router.push({
          pathname: '/gate',
          params: { pkg: validated.pkg, mode: validated.mode ?? 'base' },
        });
      } else {
        router.push({
          pathname: '/lock',
          params: { pkg: validated.pkg, reason: validated.reason ?? 'cooldown' },
        });
      }
    };

    void Linking.getInitialURL().then(handleUrl);
    const sub = Linking.addEventListener('url', (event) => handleUrl(event.url));
    return () => sub.remove();
  }, [router]);

  return (
    <>
      <StatusBar style={theme === 'eink' ? 'dark' : 'light'} backgroundColor={tokens.bg} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: tokens.bg },
          animation: 'fade',
        }}
      />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeLauncherErrorBoundary>
      <SafeAreaProvider>
        <RootNavigation />
      </SafeAreaProvider>
    </SafeLauncherErrorBoundary>
  );
}
