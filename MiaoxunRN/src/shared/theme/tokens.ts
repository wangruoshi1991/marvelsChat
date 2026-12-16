import { palettes, type Appearance, type ThemeColors } from '../theme';
import { v6Palette } from '../v6Palette';
import { xunPalette, xunV3Palette } from '../xunPalette';
import type { ThemeScheme } from './schemes';
import colors from './semanticColors.json';

export { palettes, productColors, spacing, workspaceColors } from '../theme';
export { v6Colors } from '../v6Palette';
export { xunColors } from '../xunPalette';

export { isV6Scheme, isXunScheme, type ThemeScheme } from './schemes';

// The amber design uses appearance independently of the existing screen schemes.
export type SemanticColors = Readonly<typeof colors.light>;
export const semanticColors: Readonly<Record<Appearance, SemanticColors>> =
  colors;
export const sheetBackdropColor = semanticColors.light.scrim;

export const spaces = {
  space4: 4,
  space8: 8,
  space12: 12,
  space16: 16,
  space24: 24,
  space32: 32,
} as const;

// Keep the original tab and voice dock anchors when the floor opens.
export const bottomBarTokens = {
  height: 89,
  capsuleHeight: 56,
  paddingTop: 10,
  paddingBottom: 20,
  labelGap: 3,
} as const;

export const miaoFeedTokens = { voiceDockClearance: 180 } as const;

export const radii = {
  radius4: 4,
  radius8: 8,
  radius12: 12,
  radius20: 20,
} as const;

export function paletteForScheme(
  scheme: ThemeScheme,
  appearance: Appearance,
): ThemeColors {
  const base = palettes[appearance];
  switch (scheme) {
    case 'miao':
    case 'station':
      return v6Palette(base, scheme);
    case 'xun':
    case 'floor':
      return xunPalette(base, scheme);
    case 'xunV3':
      return xunV3Palette(base);
    case 'auth':
      return base;
  }
}

export const fontSizes = {
  size9: 9,
  size10: 10,
  size11: 11,
  size11_5: 11.5,
  size12: 12,
  size13: 13,
  size14: 14,
  size15: 15,
  size15_5: 15.5,
  size16: 16,
  size17: 17,
  size18: 18,
  size19: 19,
  size20: 20,
  size21: 21,
  size22: 22,
  size23: 23,
  size24: 24,
  size25: 25,
  size26: 26,
  size28: 28,
  size30: 30,
  size32: 32,
  size34: 34,
  size46: 46,
  size48: 48,
  size49: 49,
  size120: 120,
} as const;

export const lineHeights = {
  size9: 12,
  size10: 14,
  size11: 16,
  size11_5: 16,
  size12: 18,
  size13: 20,
  size14: 20,
  size15: 22,
  size15_5: 22,
  size16: 22,
  size17: 24,
  size18: 26,
  size19: 26,
  size20: 28,
  size21: 28,
  size22: 30,
  size23: 32,
  size24: 32,
  size25: 34,
  size26: 36,
  size28: 38,
  size30: 40,
  size32: 42,
  size34: 44,
  size46: 56,
  size48: 58,
  size49: 60,
  size120: 144,
} as const satisfies Record<keyof typeof fontSizes, number>;

// Shared controls in task workspaces and second-floor tools.
export const workspaceTokens = {
  space: {
    xs: spaces.space4,
    sm: spaces.space8,
    md: spaces.space12,
    lg: spaces.space16,
    xl: 20,
    xxl: spaces.space24,
  },
  radius: { control: radii.radius8, panel: radii.radius12 },
  minTouch: 44,
  typography: {
    caption: { fontSize: fontSizes.size12, lineHeight: lineHeights.size12 },
    body: { fontSize: fontSizes.size13, lineHeight: lineHeights.size13 },
    title: {
      fontSize: fontSizes.size14,
      lineHeight: lineHeights.size14,
      fontWeight: '600' as const,
    },
    heading: {
      fontSize: fontSizes.size17,
      lineHeight: lineHeights.size17,
      fontWeight: '600' as const,
    },
  },
};
