import { palettes, type Appearance, type Palette } from '../theme';
import { v6Palette } from '../v6Palette';
import { xunPalette, xunV3Palette } from '../xunPalette';

export { palettes, productColors, spacing, workspaceColors } from '../theme';
export { v6Colors } from '../v6Palette';
export { xunColors } from '../xunPalette';

export type ThemeScheme =
  | 'miao'
  | 'xun'
  | 'xunV3'
  | 'floor'
  | 'station'
  | 'auth';

export function isV6Scheme(scheme: ThemeScheme): boolean {
  return scheme === 'miao' || scheme === 'station';
}

export function isXunScheme(scheme: ThemeScheme): boolean {
  return scheme === 'xun' || scheme === 'xunV3' || scheme === 'floor';
}

export function paletteForScheme(
  scheme: ThemeScheme,
  appearance: Appearance,
): Palette {
  const base = palettes[appearance];
  switch (scheme) {
    case 'miao':
    case 'station':
      return v6Palette(base);
    case 'xun':
    case 'floor':
      return xunPalette(base);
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

// Shared controls in task workspaces and second-floor tools.
export const workspaceTokens = {
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 },
  radius: { control: 8, panel: 12 },
  minTouch: 44,
  typography: {
    caption: { fontSize: fontSizes.size12, lineHeight: 18 },
    body: { fontSize: fontSizes.size13, lineHeight: 20 },
    title: {
      fontSize: fontSizes.size14,
      lineHeight: 20,
      fontWeight: '600' as const,
    },
    heading: {
      fontSize: fontSizes.size17,
      lineHeight: 24,
      fontWeight: '600' as const,
    },
  },
};
