# Mobile design

Design source of truth. Read before any UI change.

## App read

Recipe and guided-cooking app for home cooks. Warm editorial language: serif titles, terracotta accent, cream surfaces.
Platforms: iOS first-class, Android and web best-effort. Posture: unified brand over native iOS chrome.

Dials: expression 5, motion 3, density 4.

## Navigation

Tabs: Home, Recipes, 3D Kitchen, Favorites, plus Studio on devices signed in as the chef. On the web the bar is 60pt high with the icon above the label, at every width. Pushed: `recipe/[id]`, `steps/[id]`, `region/[id]`, `search`, `ask-chef`, `ar/[id]`.
`region/all` lists every region. Pushed list screens use the native stack header (large title on `search` and `region`).
Immersive screens (recipe hero, 3D kitchen, ask-chef, AR) draw their own round 44pt back button over the media.

## Web on wide screens

From 600pt wide (and over 520pt high) the website runs in a centred 430pt phone column (`src/theme/frame.ts`, applied in `src/app/_layout.tsx`). `/webar` and `/kitchen` keep their own full-width layouts: in the 3D Kitchen the step card stands beside Luca from 900pt wide, and on a phone on its side. Screens that branch on the window width must use the column width when `usePhoneFrame()` is true.

## Tokens (`src/theme/colors.ts`)

- Color: one accent (`terracotta`), one warm neutral ramp (`cream`, `creamDark`, `card`, `line`, `muted`, `ink`). No inline hex in screens.
- Type: `type.largeTitle / title / headline / body / subhead / footnote` (iOS HIG sizes in Libre Baskerville and Source Sans 3). No ad hoc font sizes on content screens.
- Radius: `radius.sm 10 / md 14 / lg 20`, always with `borderCurve: 'continuous'`.
- Screen padding: `gutter` (20) everywhere.

## Components (`src/components/ui.tsx`)

- `Tap` replaces bare `Pressable` (iOS dimmed press state, button role).
- Lists are `Group` + `ListRow` (inset grouped, hairline separators, chevron), not stacks of cards.
- `Segmented` for 2 to 3 exclusive views; `Chips` for filters.
- Buttons: one `PrimaryButton` per screen, `TintedButton` for secondary actions. Touch targets are 44pt minimum.

## Not done yet

Dark mode (app is locked to light in `app.json`), haptics (`expo-haptics` not installed), native tab bar.

## Added with the hands-free phases

- `StepTimer` (src/components/StepTimer.tsx): one row inside the step card, tabular digits, outlined 44pt Start/Pause, icon Reset. Shown only when the step has a time. `onDark` for the AR card.
- Ask the Chef: mute toggle sits in the header's trailing slot (volume icon); a pending reply shows as a chef bubble with an ellipsis; mic hint text states what the mic does in this runtime.
- Motion: none added. Timer digits update in place.
- Not verified on device: voice input, spoken replies and vibration on iOS/Android.
