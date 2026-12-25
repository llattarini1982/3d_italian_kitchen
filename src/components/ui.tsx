import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { colors, fonts, gutter, radius, type } from '@/theme/colors';

/** Pressable with the iOS dimmed press state. Use this instead of a bare Pressable. */
export function Tap({ style, ...props }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={6}
      {...props}
      style={({ pressed }) => [style, pressed && styles.pressed]}
    />
  );
}

export function IconButton({
  name,
  onPress,
  label,
  color = colors.ink,
  background = colors.card,
}: {
  name: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  label: string;
  color?: string;
  background?: string;
}) {
  return (
    <Tap accessibilityLabel={label} onPress={onPress} style={[styles.iconButton, { backgroundColor: background }]}>
      <Ionicons name={name} size={22} color={color} />
    </Tap>
  );
}

export function PrimaryButton({
  label,
  onPress,
  icon,
}: {
  label: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <Tap onPress={onPress} style={styles.primary}>
      {icon ? <Ionicons name={icon} size={20} color={colors.white} /> : null}
      <Text style={styles.primaryLabel} maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </Tap>
  );
}

/** iOS "tinted" button: accent text on a soft fill. */
export function TintedButton({
  label,
  onPress,
  icon,
  stacked,
  disabled,
}: {
  label: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Icon above the label, so three fit side by side on a phone. */
  stacked?: boolean;
  disabled?: boolean;
}) {
  return (
    <Tap onPress={onPress} disabled={disabled} style={[styles.tinted, stacked && styles.tintedStacked, disabled && styles.disabled]}>
      {icon ? <Ionicons name={icon} size={18} color={colors.terracotta} /> : null}
      <Text style={[styles.tintedLabel, stacked && styles.tintedLabelStacked]} maxFontSizeMultiplier={1.4} numberOfLines={1}>
        {label}
      </Text>
    </Tap>
  );
}

export function SectionHeader({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={[type.title, styles.sectionTitle]}>{title}</Text>
      {action && onAction ? (
        <Tap onPress={onAction} hitSlop={12}>
          <Text style={styles.sectionAction}>{action}</Text>
        </Tap>
      ) : null}
    </View>
  );
}

/** Horizontally scrolling filter chips. Bleeds to the screen edge, so place it outside padded containers. */
export function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {options.map((item) => {
        const active = item === value;
        return (
          <Tap
            key={item}
            onPress={() => onChange(item)}
            accessibilityState={{ selected: active }}
            style={[styles.chip, active && styles.chipActive]}>
            <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{item}</Text>
          </Tap>
        );
      })}
    </ScrollView>
  );
}

/**
 * Approximation of the iOS segmented control (UISegmentedControl) in brand colors.
 * `onDark` is for use over the 3D scene.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  onDark,
}: {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  onDark?: boolean;
}) {
  return (
    <View style={[styles.segmented, onDark && styles.segmentedDark]} accessibilityRole="tablist">
      {options.map((item) => {
        const active = item === value;
        return (
          <Tap
            key={item}
            hitSlop={0}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(item)}
            style={[styles.segment, onDark && styles.segmentDark, active && styles.segmentActive]}>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
              style={[styles.segmentLabel, onDark && !active && styles.segmentLabelDark, active && styles.segmentLabelActive]}>
              {item}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

/** Inset grouped list surface (iOS Settings style). Children are ListRows. */
export function Group({ children }: { children: ReactNode }) {
  return <View style={styles.group}>{children}</View>;
}

export function ListRow({
  title,
  subtitle,
  image,
  onPress,
  last,
  badge,
  disabled = false,
}: {
  title: string;
  subtitle?: string;
  image?: number | string;
  onPress: () => void;
  /** Optional small label shown above the title, e.g. a gold PRO badge. */
  badge?: ReactNode;
  /** Hides the separator on the final row of a Group. */
  last?: boolean;
  /** Greys the row out and ignores taps, e.g. a coming-soon recipe. */
  disabled?: boolean;
}) {
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      accessibilityState={{ disabled }}
      hitSlop={0}
      style={[styles.row, disabled && styles.disabled]}>
      {image ? <Image source={image} style={styles.rowImage} contentFit="cover" /> : null}
      <View style={[styles.rowBody, !last && styles.rowDivider]}>
        <View style={styles.rowCopy}>
          {badge}
          <Text style={styles.rowTitle} numberOfLines={2}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={type.subhead} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.line} />
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.5 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    backgroundColor: colors.terracotta,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    minHeight: 50,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryLabel: { ...type.headline, color: colors.white },
  tinted: {
    flex: 1,
    backgroundColor: colors.chip,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    minHeight: 44,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  tintedStacked: { flexDirection: 'column', gap: 2, paddingHorizontal: 2, paddingVertical: 6 },
  tintedLabelStacked: { fontSize: 14 },
  tintedLabel: { fontFamily: fonts.sansSemi, fontSize: 15, color: colors.terracotta },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 12,
  },
  sectionTitle: { flexShrink: 1 },
  sectionAction: { fontFamily: fonts.sans, color: colors.terracotta, fontSize: 17 },
  chips: { gap: 8, paddingHorizontal: gutter },
  chip: {
    backgroundColor: colors.chip,
    borderRadius: 999,
    paddingHorizontal: 16,
    minHeight: 36,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.terracotta },
  chipLabel: { fontFamily: fonts.sansSemi, fontSize: 15, color: colors.ink },
  chipLabelActive: { color: colors.white },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.creamDark,
    borderRadius: radius.sm,
    borderCurve: 'continuous',
    padding: 2,
  },
  segmentedDark: { backgroundColor: 'rgba(28, 20, 16, 0.6)' },
  // As wide as its word needs, for the narrow row above the 3D kitchen.
  segmentDark: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', paddingHorizontal: 6 },
  segment: {
    flex: 1,
    minHeight: 32,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm - 2,
    borderCurve: 'continuous',
  },
  segmentActive: {
    backgroundColor: colors.card,
    shadowColor: colors.ink,
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentLabel: { fontFamily: fonts.sans, fontSize: 13, color: colors.ink },
  segmentLabelDark: { color: colors.white },
  segmentLabelActive: { fontFamily: fonts.sansSemi, color: colors.ink },
  group: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12, gap: 12 },
  rowImage: { width: 60, height: 60, borderRadius: radius.sm, backgroundColor: colors.creamDark },
  rowBody: {
    flex: 1,
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 12,
    paddingVertical: 8,
  },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: fonts.serif, fontSize: 17, lineHeight: 22, color: colors.ink },
});
