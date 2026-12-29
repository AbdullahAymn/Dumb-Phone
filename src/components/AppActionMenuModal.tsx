import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  isCriticalSystemPackage,
  isDefaultSensitiveFinancialPackage,
  type InstalledApp,
} from '../engine';
import { useGuardStore } from '../store/useGuardStore';
import { MONO_FONT, type ThemeTokens } from '../theme/tokens';

interface AppActionMenuModalProps {
  app: InstalledApp | null;
  tokens: ThemeTokens;
  onClose: () => void;
  onFeedback?: (message: string) => void;
}

export function AppActionMenuModal({
  app,
  tokens,
  onClose,
  onFeedback,
}: AppActionMenuModalProps) {
  const config = useGuardStore((s) => s.config);
  const toggleFavorite = useGuardStore((s) => s.toggleFavorite);
  const removeFavorite = useGuardStore((s) => s.removeFavorite);
  const moveFavorite = useGuardStore((s) => s.moveFavorite);
  const toggleLockedApp = useGuardStore((s) => s.toggleLockedApp);
  const toggleSensitiveApp = useGuardStore((s) => s.toggleSensitiveApp);
  const toggleHidden = useGuardStore((s) => s.toggleHidden);
  const renameApp = useGuardStore((s) => s.renameApp);
  const addGuardedApp = useGuardStore((s) => s.addGuardedApp);
  const requestRemoveGuardedApp = useGuardStore((s) => s.requestRemoveGuardedApp);
  const getDisplayLabel = useGuardStore((s) => s.getDisplayLabel);

  const [renameMode, setRenameMode] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');

  useEffect(() => {
    if (app) {
      setRenameMode(false);
      setRenameDraft(getDisplayLabel(app.packageName, app.label));
    }
  }, [app, getDisplayLabel]);

  if (!app) return null;

  const pkg = app.packageName;
  const displayLabel = getDisplayLabel(pkg, app.label);
  const isProtected = isCriticalSystemPackage(pkg);
  const isFavorite = config.favoritePackages.includes(pkg);
  const favIndex = config.favoritePackages.indexOf(pkg);
  const isLocked = config.lockedPackages.includes(pkg);
  const isGuarded = config.guardedPackages.includes(pkg);
  const isSensitive =
    isDefaultSensitiveFinancialPackage(pkg) || config.sensitivePackages.includes(pkg);
  const isHidden = config.hiddenPackages.includes(pkg);

  const notify = (msg: string) => {
    onFeedback?.(msg);
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.card,
            { backgroundColor: tokens.elevated, borderColor: tokens.border },
          ]}
          onPress={() => {}}
        >
          <View style={[styles.header, { borderBottomColor: tokens.border }]}>
            <View style={styles.headerTextWrap}>
              <Text style={[styles.title, { color: tokens.textPrimary }]} numberOfLines={1}>
                {displayLabel}
              </Text>
              <Text style={[styles.pkg, { color: tokens.textDisabled }]} numberOfLines={1}>
                {pkg}
                {app.profileTag === 'work' ? ' [W]' : ''}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Text style={[styles.closeIcon, { color: tokens.textSecondary }]}>✕</Text>
            </Pressable>
          </View>

          <View style={styles.tagRow}>
            {isFavorite ? (
              <Text style={[styles.tag, { color: tokens.textPrimary, borderColor: tokens.textPrimary }]}>
                ON HOME
              </Text>
            ) : null}
            {isLocked ? (
              <Text style={[styles.tag, { color: tokens.amber, borderColor: tokens.amber }]}>
                PIN/BIOMETRIC LOCK
              </Text>
            ) : null}
            {isGuarded ? (
              <Text style={[styles.tag, { color: tokens.amber, borderColor: tokens.amber }]}>
                GUARDED
              </Text>
            ) : null}
            {isSensitive ? (
              <Text style={[styles.tag, { color: tokens.textPrimary, borderColor: tokens.textPrimary }]}>
                BANKING SAFE
              </Text>
            ) : null}
            {isProtected ? (
              <Text style={[styles.tag, { color: tokens.textSecondary, borderColor: tokens.border }]}>
                PROTECTED
              </Text>
            ) : null}
          </View>

          {renameMode ? (
            <View style={styles.renameBlock}>
              <TextInput
                autoFocus
                value={renameDraft}
                onChangeText={setRenameDraft}
                placeholder="Custom display label..."
                placeholderTextColor={tokens.textDisabled}
                style={[
                  styles.input,
                  { color: tokens.textPrimary, borderColor: tokens.border },
                ]}
              />
              <View style={styles.splitRow}>
                <Pressable
                  style={[styles.btn, styles.flexBtn, { backgroundColor: tokens.ctaBg, borderColor: tokens.ctaBg }]}
                  onPress={async () => {
                    await renameApp(pkg, renameDraft);
                    notify(`Renamed ${app.label}.`);
                    onClose();
                  }}
                >
                  <Text style={[styles.btnText, { color: tokens.ctaFg }]}>Save Label</Text>
                </Pressable>
                <Pressable
                  style={[styles.btn, styles.flexBtn, { borderColor: tokens.border }]}
                  onPress={async () => {
                    await renameApp(pkg, '');
                    notify(`Reset label for ${app.label}.`);
                    onClose();
                  }}
                >
                  <Text style={[styles.btnText, { color: tokens.textSecondary }]}>Reset</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.actions}>
              <Pressable
                style={[
                  styles.btn,
                  { borderColor: isFavorite ? tokens.critical : tokens.textPrimary },
                ]}
                onPress={async () => {
                  if (isFavorite) {
                    await removeFavorite(pkg);
                    notify(`Deleted ${displayLabel} from Home Screen.`);
                  } else {
                    const res = await toggleFavorite(pkg);
                    notify(res.ok ? `Added ${displayLabel} to Home Screen.` : (res.error ?? 'Unable to add.'));
                  }
                  onClose();
                }}
              >
                <Text
                  style={[
                    styles.btnText,
                    { color: isFavorite ? tokens.critical : tokens.textPrimary },
                  ]}
                >
                  {isFavorite ? '✕ Delete from Home Screen' : '+ Add to Home Screen'}
                </Text>
              </Pressable>

              {isFavorite && config.favoritePackages.length > 1 ? (
                <View style={styles.splitRow}>
                  <Pressable
                    disabled={favIndex <= 0}
                    style={[
                      styles.btn,
                      styles.flexBtn,
                      { borderColor: tokens.border, opacity: favIndex <= 0 ? 0.35 : 1 },
                    ]}
                    onPress={async () => {
                      await moveFavorite(pkg, 'up');
                      notify(`Moved ${displayLabel} up.`);
                    }}
                  >
                    <Text style={[styles.btnText, { color: tokens.textPrimary }]}>↑ Move Up</Text>
                  </Pressable>
                  <Pressable
                    disabled={favIndex >= config.favoritePackages.length - 1}
                    style={[
                      styles.btn,
                      styles.flexBtn,
                      {
                        borderColor: tokens.border,
                        opacity: favIndex >= config.favoritePackages.length - 1 ? 0.35 : 1,
                      },
                    ]}
                    onPress={async () => {
                      await moveFavorite(pkg, 'down');
                      notify(`Moved ${displayLabel} down.`);
                    }}
                  >
                    <Text style={[styles.btnText, { color: tokens.textPrimary }]}>↓ Move Down</Text>
                  </Pressable>
                </View>
              ) : null}

              {!isProtected ? (
                <Pressable
                  style={[styles.btn, { borderColor: isLocked ? tokens.amber : tokens.border }]}
                  onPress={async () => {
                    const res = await toggleLockedApp(pkg, displayLabel);
                    if (res.ok) {
                      notify(
                        res.locked
                          ? `Locked ${displayLabel} with Fingerprint / PIN.`
                          : `Removed lock from ${displayLabel}.`
                      );
                    } else {
                      notify(res.error ?? 'Could not update app lock.');
                    }
                    onClose();
                  }}
                >
                  <Text style={[styles.btnText, { color: isLocked ? tokens.amber : tokens.textPrimary }]}>
                    {isLocked
                      ? '🔓 Remove Fingerprint / PIN Lock'
                      : '🔒 Lock with Fingerprint / PIN'}
                  </Text>
                </Pressable>
              ) : null}

              {!isProtected ? (
                <Pressable
                  style={[styles.btn, { borderColor: isSensitive ? tokens.textPrimary : tokens.border }]}
                  onPress={async () => {
                    const res = await toggleSensitiveApp(pkg);
                    notify(
                      res.ok
                        ? res.sensitive
                          ? `${displayLabel} marked as Sensitive / Banking Safe.`
                          : `Removed Sensitive tag from ${displayLabel}.`
                        : (res.error ?? 'Built-in protected app.')
                    );
                    onClose();
                  }}
                >
                  <Text style={[styles.btnText, { color: tokens.textPrimary }]}>
                    {isSensitive
                      ? '🛡 Protected Banking / Sensitive App'
                      : '🛡 Mark as Sensitive / Banking App'}
                  </Text>
                </Pressable>
              ) : null}

              {!isProtected && !isSensitive ? (
                <Pressable
                  style={[styles.btn, { borderColor: isGuarded ? tokens.amber : tokens.border }]}
                  onPress={async () => {
                    if (isGuarded) {
                      const res = await requestRemoveGuardedApp(pkg);
                      notify(
                        res.appliedImmediately
                          ? `Removed guard from ${displayLabel}.`
                          : `Queued removing guard for ${displayLabel} (24h delay).`
                      );
                    } else {
                      const res = await addGuardedApp(pkg);
                      notify(res.ok ? `${displayLabel} guarded (15m daily limit).` : (res.error ?? ''));
                    }
                    onClose();
                  }}
                >
                  <Text style={[styles.btnText, { color: isGuarded ? tokens.amber : tokens.textPrimary }]}>
                    {isGuarded ? '⏱ Remove Guard (24h Delay)' : '⏱ Guard App (15m Limit)'}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                style={[styles.btn, { borderColor: tokens.border }]}
                onPress={() => setRenameMode(true)}
              >
                <Text style={[styles.btnText, { color: tokens.textPrimary }]}>✎ Rename App</Text>
              </Pressable>

              {!isProtected ? (
                <Pressable
                  style={[styles.btn, { borderColor: tokens.border }]}
                  onPress={async () => {
                    const res = await toggleHidden(pkg);
                    notify(
                      res.ok
                        ? isHidden
                          ? `Unhid ${displayLabel}.`
                          : `Hidden ${displayLabel} from All Apps.`
                        : (res.error ?? 'Protected system app.')
                    );
                    onClose();
                  }}
                >
                  <Text style={[styles.btnText, { color: tokens.textSecondary }]}>
                    {isHidden ? '◌ Unhide in All Apps' : '◌ Hide from All Apps'}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable style={styles.closeBtn} onPress={onClose}>
                <Text style={[styles.closeLabel, { color: tokens.textSecondary }]}>Close</Text>
              </Pressable>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomWidth: 1,
    paddingBottom: 10,
    gap: 10,
  },
  headerTextWrap: { flex: 1 },
  title: { fontSize: 18, fontWeight: '500' },
  pkg: { fontFamily: MONO_FONT, fontSize: 10, marginTop: 2 },
  closeIcon: { fontFamily: MONO_FONT, fontSize: 15, paddingHorizontal: 4 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    letterSpacing: 0.6,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  renameBlock: { gap: 10 },
  input: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
  },
  actions: { gap: 8 },
  splitRow: { flexDirection: 'row', gap: 8 },
  flexBtn: { flex: 1 },
  btn: {
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  btnText: { fontSize: 13, fontWeight: '500' },
  closeBtn: { paddingVertical: 8, alignItems: 'center', marginTop: 2 },
  closeLabel: { fontFamily: MONO_FONT, fontSize: 11.5 },
});
