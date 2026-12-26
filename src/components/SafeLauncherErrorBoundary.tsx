import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { DumbPhoneService } from '../native/DumbPhoneService';
import { MONO_FONT } from '../theme/tokens';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

/**
 * Crash-Safe Root Launcher Error Boundary ("No Hurt for the Phone").
 * Because Dumb-Phone acts as Android's ROLE_HOME launcher, an uncaught UI exception
 * MUST NEVER leave the user without access to Calls, Settings, or switching launchers.
 */
export class SafeLauncherErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected launcher error.' };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Deliberately no remote error telemetry (OWASP M6 privacy invariant).
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.inner}>
          <Text style={styles.badge}>EMERGENCY SAFE MODE</Text>
          <Text style={styles.title}>Launcher Recovered Safely</Text>
          <Text style={styles.body}>
            A UI error occurred. Your phone, calls, and settings remain completely accessible.
          </Text>
          <Text style={styles.detail}>{this.state.message}</Text>

          <View style={styles.actions}>
            <Pressable
              style={[styles.btn, styles.btnPrimary]}
              onPress={() => void DumbPhoneService.openDialer()}
            >
              <Text style={[styles.btnText, styles.btnPrimaryText]}>Open Phone Dialer</Text>
            </Pressable>
            <Pressable
              style={styles.btn}
              onPress={() => void DumbPhoneService.openSystemSettings()}
            >
              <Text style={styles.btnText}>Open Android Settings</Text>
            </Pressable>
            <Pressable
              style={styles.btn}
              onPress={() => void DumbPhoneService.openDefaultHomeSettings()}
            >
              <Text style={styles.btnText}>Switch Default Launcher</Text>
            </Pressable>
            <Pressable style={styles.linkBtn} onPress={this.handleReset}>
              <Text style={styles.linkText}>Retry Normal Launcher UI</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  inner: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 12 },
  badge: {
    color: '#F59E0B',
    fontFamily: MONO_FONT,
    fontSize: 11,
    letterSpacing: 1.2,
  },
  title: { color: '#F5F5F5', fontSize: 22, fontWeight: '500' },
  body: { color: '#8A8A8A', fontSize: 14, lineHeight: 20 },
  detail: { color: '#4D4D4D', fontFamily: MONO_FONT, fontSize: 11, marginTop: 4 },
  actions: { marginTop: 18, gap: 10 },
  btn: {
    borderWidth: 1,
    borderColor: '#1F1F1F',
    backgroundColor: '#0A0A0A',
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  btnPrimary: { backgroundColor: '#F5F5F5', borderColor: '#F5F5F5' },
  btnText: { color: '#F5F5F5', fontSize: 14, fontWeight: '500' },
  btnPrimaryText: { color: '#000000' },
  linkBtn: { paddingVertical: 10, alignItems: 'center' },
  linkText: { color: '#8A8A8A', fontSize: 13 },
});
