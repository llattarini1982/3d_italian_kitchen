import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { Tap } from '@/components/ui';
import { stepMinutes } from '@/data/stepDuration';
import type { RecipeStep } from '@/data/types';
import { pauseTimer, resetTimer, startTimer, timerKey, useTimer } from '@/state/timers';
import { colors, fonts } from '@/theme/colors';

function clock(ms: number) {
  const total = Math.ceil(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}

/** Start, pause and reset timer for a step. Renders nothing when the step has no cooking time. */
export function StepTimer({
  recipeId,
  stepIndex,
  step,
  onDark = false,
}: {
  recipeId: string;
  stepIndex: number;
  step: RecipeStep;
  onDark?: boolean;
}) {
  const key = timerKey(recipeId, stepIndex);
  const timer = useTimer(key);
  const minutes = step.timerMinutes ?? stepMinutes(step.instruction);
  if (!minutes) return null;

  const durationMs = minutes * 60_000;
  const running = !!timer && timer.endsAt !== null;
  const tint = onDark ? colors.white : colors.terracotta;

  return (
    <View style={styles.row} accessibilityLiveRegion="polite">
      <Ionicons name={timer?.done ? 'alarm' : 'timer-outline'} size={22} color={tint} />
      <Text style={[styles.time, { color: onDark ? colors.white : colors.ink }]} maxFontSizeMultiplier={1.4}>
        {timer?.done ? 'Time is up' : clock(timer?.leftMs ?? durationMs)}
      </Text>
      {timer?.done ? null : (
        <Tap
          style={[styles.button, { borderColor: tint }]}
          onPress={() => (running ? pauseTimer(key) : startTimer(key, durationMs, step.title))}
          accessibilityLabel={running ? 'Pause timer' : `Start ${minutes} minute timer`}>
          <Ionicons name={running ? 'pause' : 'play'} size={16} color={tint} />
          <Text style={[styles.label, { color: tint }]} maxFontSizeMultiplier={1.4}>
            {running ? 'Pause' : timer ? 'Resume' : 'Start'}
          </Text>
        </Tap>
      )}
      {timer ? (
        <Tap style={styles.reset} onPress={() => resetTimer(key)} accessibilityLabel="Reset timer">
          <Ionicons name="refresh" size={20} color={tint} />
        </Tap>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, minHeight: 44 },
  time: { fontFamily: fonts.sansSemi, fontSize: 20, fontVariant: ['tabular-nums'], flex: 1 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1.5,
  },
  label: { fontFamily: fonts.sansSemi, fontSize: 17 },
  reset: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
