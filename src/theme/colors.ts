export const colors = {
  cream: '#FBF6EE',
  creamDark: '#F3E6D4',
  card: '#FFFDF9',
  ink: '#2C241C',
  muted: '#7A6A5C',
  terracotta: '#C4533A',
  terracottaDark: '#9E3E2A',
  olive: '#6E7F4F',
  hologram: '#7AD7FF',
  hologramDeep: '#1B6F99',
  kitchen: '#1A120C',
  line: '#E7D8C6',
  white: '#FFFFFF',
  chip: '#F6E7D8',
  danger: '#8C2F2F',
  // Welcome intro (dark hologram stage)
  night: '#07090C',
  gold: '#F2B63C',
  goldBright: '#FFD166',
  goldInk: '#2A1A00',
} as const;

export const fonts = {
  serif: 'LibreBaskerville_700Bold',
  serifRegular: 'LibreBaskerville_400Regular',
  sans: 'SourceSans3_400Regular',
  sansSemi: 'SourceSans3_600SemiBold',
  sansBold: 'SourceSans3_700Bold',
} as const;

// iOS text styles (HIG sizes) in the brand fonts. Screens spread these instead of ad hoc sizes.
export const type = {
  largeTitle: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 38, color: colors.ink },
  title: { fontFamily: fonts.serif, fontSize: 22, lineHeight: 28, color: colors.ink },
  headline: { fontFamily: fonts.sansSemi, fontSize: 17, lineHeight: 22, color: colors.ink },
  body: { fontFamily: fonts.sans, fontSize: 17, lineHeight: 22, color: colors.ink },
  subhead: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 20, color: colors.muted },
  footnote: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 18, color: colors.muted },
} as const;

export const radius = { sm: 10, md: 14, lg: 20 } as const;

/** Screen horizontal padding, same on every screen. */
export const gutter = 20;
