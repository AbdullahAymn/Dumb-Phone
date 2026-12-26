import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScreenContainer } from '../../src/components/ScreenContainer';
import { useGuardStore } from '../../src/store/useGuardStore';
import { MONO_FONT, getThemeTokens } from '../../src/theme/tokens';

const DURATION_OPTIONS = [
  { hours: 6, label: '6h' },
  { hours: 12, label: '12h' },
  { hours: 24, label: '1d' },
  { hours: 48, label: '2d' },
  { hours: 72, label: '3d' },
  { hours: 120, label: '5d' },
  { hours: 168, label: '7d' },
];

function formatVacDuration(hours: number): string {
  if (hours >= 24 && hours % 24 === 0) {
    const days = hours / 24;
    return days === 1 ? '1 day (24h)' : `${days} days (${hours}h)`;
  }
  return `${hours}h`;
}

export default function VacationScreen() {
  const router = useRouter();
  const config = useGuardStore((s) => s.config);
  const upcomingVacation = useGuardStore((s) => s.upcomingVacation);
  const bookVacation = useGuardStore((s) => s.bookVacation);
  const shortenVacation = useGuardStore((s) => s.shortenVacation);
  const cancelVacation = useGuardStore((s) => s.cancelVacation);
  const tokens = getThemeTokens(config.theme);

  const [selectedDayOffset, setSelectedDayOffset] = useState(2);
  const [selectedHours, setSelectedHours] = useState(72); // default 3 days
  const [feedback, setFeedback] = useState<string | null>(null);

  const dayChoices = useMemo(() => {
    const base = new Date();
    base.setHours(10, 0, 0, 0);
    return Array.from({ length: 6 }, (_, idx) => {
      const d = new Date(base.getTime() + idx * 24 * 60 * 60 * 1000);
      const locked = idx * 24 < config.minVacationLeadHours;
      return {
        offset: idx,
        label: d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' }),
        sub: locked ? `<${config.minVacationLeadHours}h` : `+${idx * 24}h`,
        locked,
        startWallTimeMs: d.getTime(),
      };
    });
  }, [config.minVacationLeadHours]);

  const activePass =
    upcomingVacation && !upcomingVacation.cancelled && upcomingVacation.endWallTimeMs > Date.now()
      ? upcomingVacation
      : null;

  const chosenDay = dayChoices[selectedDayOffset] ?? dayChoices[2];

  const handleBook = async () => {
    if (!chosenDay) return;
    const minValidStart = Math.max(
      chosenDay.startWallTimeMs,
      Date.now() + (config.minVacationLeadHours + 0.05) * 60 * 60 * 1000
    );
    const res = await bookVacation(minValidStart, selectedHours);
    setFeedback(
      res.ok
        ? `Scheduled ${formatVacDuration(selectedHours)} starting ${chosenDay.label}.`
        : (res.error ?? 'Could not schedule break.')
    );
  };

  return (
    <ScreenContainer tokens={tokens}>
      <Pressable onPress={() => router.back()} hitSlop={10}>
        <Text style={[styles.back, { color: tokens.textSecondary }]}>← Guard Hub</Text>
      </Pressable>
      <Text style={[styles.title, { color: tokens.textPrimary }]}>Scheduled Break</Text>
      <Text style={[styles.sub, { color: tokens.textSecondary }]}>
        Multi-day breaks supported up to {Math.round(config.maxVacationHours / 24)} days (
        {config.maxVacationHours}h). Must be booked ≥{config.minVacationLeadHours}h in advance with a{' '}
        {config.vacationGapDays}-day gap between breaks.
      </Text>

      {feedback ? <Text style={[styles.feedback, { color: tokens.amber }]}>{feedback}</Text> : null}

      <ScrollView>
        {activePass ? (
          <View style={styles.section}>
            <View
              style={[
                styles.passCard,
                { borderColor: tokens.textPrimary, backgroundColor: tokens.elevated },
              ]}
            >
              <Text style={[styles.badge, { borderColor: tokens.textPrimary, color: tokens.textPrimary }]}>
                SCHEDULED
              </Text>
              <Text style={[styles.passTitle, { color: tokens.textPrimary }]}>
                {new Date(activePass.startWallTimeMs).toLocaleString('en-US', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
              <Text style={[styles.meta, { color: tokens.textSecondary }]}>
                Duration: {formatVacDuration(activePass.durationHours)}
              </Text>
            </View>

            <Pressable
              style={[styles.btn, { borderColor: tokens.border, backgroundColor: tokens.elevated }]}
              disabled={activePass.durationHours <= 1}
              onPress={async () => {
                const step = activePass.durationHours > 24 ? 24 : 2;
                const res = await shortenVacation(step);
                setFeedback(res.ok ? `Shortened by -${step === 24 ? '1d' : '2h'}.` : (res.error ?? ''));
              }}
            >
              <Text style={[styles.btnText, { color: tokens.textPrimary }]}>
                Shorten ({activePass.durationHours > 24 ? '-1d' : '-2h'}) · Instant
              </Text>
            </Pressable>

            <Pressable
              style={[styles.btn, { borderColor: tokens.amber }]}
              onPress={async () => {
                await cancelVacation();
                setFeedback('Scheduled break cancelled immediately.');
              }}
            >
              <Text style={[styles.btnText, { color: tokens.amber }]}>
                Cancel Break · Instant
              </Text>
            </Pressable>

            <Pressable
              style={[styles.btn, { borderColor: tokens.border, opacity: 0.5 }]}
              disabled
            >
              <Text style={[styles.btnText, { color: tokens.textDisabled }]}>
                Move Earlier (Blocked &lt;{config.minVacationLeadHours}h)
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.section}>
            <Text style={[styles.label, { color: tokens.textSecondary }]}>
              START DATE (LEAD-TIME SHIELD)
            </Text>
            <View style={styles.grid3}>
              {dayChoices.map((d) => {
                const selected = selectedDayOffset === d.offset && !d.locked;
                return (
                  <Pressable
                    key={d.offset}
                    disabled={d.locked}
                    onPress={() => setSelectedDayOffset(d.offset)}
                    style={[
                      styles.chip,
                      {
                        borderColor: selected ? tokens.ctaBg : tokens.border,
                        borderStyle: d.locked ? 'dashed' : 'solid',
                        backgroundColor: selected ? tokens.ctaBg : 'transparent',
                        opacity: d.locked ? 0.55 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: selected
                          ? tokens.ctaFg
                          : d.locked
                            ? tokens.textDisabled
                            : tokens.textPrimary,
                        fontSize: 12,
                        fontWeight: '500',
                      }}
                    >
                      {d.label}
                    </Text>
                    <Text
                      style={{
                        color: selected ? tokens.ctaFg : tokens.textSecondary,
                        fontFamily: MONO_FONT,
                        fontSize: 10,
                      }}
                    >
                      {d.sub}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.label, { color: tokens.textSecondary }]}>
              DURATION (MAX {Math.round(config.maxVacationHours / 24)} DAYS)
            </Text>
            <View style={styles.grid4}>
              {DURATION_OPTIONS.filter((opt) => opt.hours <= config.maxVacationHours).map((opt) => {
                const selected = selectedHours === opt.hours;
                return (
                  <Pressable
                    key={opt.hours}
                    onPress={() => setSelectedHours(opt.hours)}
                    style={[
                      styles.chip,
                      {
                        borderColor: selected ? tokens.ctaBg : tokens.border,
                        backgroundColor: selected ? tokens.ctaBg : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: selected ? tokens.ctaFg : tokens.textPrimary,
                        fontFamily: MONO_FONT,
                        fontSize: 12,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View
              style={[
                styles.summaryBox,
                { borderColor: tokens.border, backgroundColor: tokens.elevated },
              ]}
            >
              <Text style={[styles.summaryText, { color: tokens.textPrimary }]}>
                Selected: {chosenDay?.label} · 10:00 for {formatVacDuration(selectedHours)}
              </Text>
              <Text style={[styles.meta, { color: tokens.textSecondary }]}>
                Cancel or shorten anytime. Cannot pull earlier.
              </Text>
            </View>

            <Pressable
              style={[styles.primaryBtn, { backgroundColor: tokens.ctaBg }]}
              onPress={() => void handleBook()}
            >
              <Text style={[styles.primaryText, { color: tokens.ctaFg }]}>Schedule Break</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  back: { fontSize: 13, marginBottom: 14 },
  title: { fontSize: 22, fontWeight: '500' },
  sub: { fontSize: 12.5, lineHeight: 18, marginTop: 6, marginBottom: 14 },
  feedback: { fontFamily: MONO_FONT, fontSize: 11, marginBottom: 10 },
  section: { gap: 12 },
  label: { fontFamily: MONO_FONT, fontSize: 10, letterSpacing: 0.7, marginTop: 4 },
  grid3: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grid4: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    width: '31%',
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 2,
  },
  summaryBox: { borderWidth: 1, padding: 12, gap: 4, marginTop: 4 },
  summaryText: { fontSize: 13, fontWeight: '500' },
  meta: { fontFamily: MONO_FONT, fontSize: 11 },
  primaryBtn: { paddingVertical: 14, alignItems: 'center', marginTop: 4 },
  primaryText: { fontSize: 14, fontWeight: '500' },
  passCard: { borderWidth: 1, padding: 14, gap: 6 },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    fontFamily: MONO_FONT,
    fontSize: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  passTitle: { fontSize: 16, fontWeight: '500' },
  btn: { borderWidth: 1, paddingVertical: 13, alignItems: 'center' },
  btnText: { fontSize: 13, fontWeight: '500' },
});
