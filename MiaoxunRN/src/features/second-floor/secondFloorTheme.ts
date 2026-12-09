import type { Appearance, ThemeColors } from '../../shared/theme';
import {
  isV6Scheme,
  isXunScheme,
  paletteForScheme,
  workspaceColors,
  type ThemeScheme,
} from '../../shared/theme/tokens';

/** V15 keeps filled controls and inline accent text on separate teal roles. */
export const secondFloorXunStyles = {
  primaryButton: {
    borderRadius: 12,
    paddingHorizontal: 17,
    paddingVertical: 13,
  },
  secondaryButton: {
    borderColor: '#cedae5',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  primaryLabel: {
    color: '#073b3d',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600' as const,
  },
  secondaryLabel: {
    color: '#425b71',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400' as const,
  },
} as const;

export type SecondFloorTheme = {
  scheme: ThemeScheme;
  colors: ThemeColors;
  accent: string;
  v6: boolean;
  xun: boolean;
};

/** V15's floor pages use the softer `.xun-light` roles inside the Xun shell. */
export function secondFloorTheme(
  scheme: ThemeScheme,
  appearance: Appearance,
): SecondFloorTheme {
  const palette = paletteForScheme(scheme, appearance);
  const v6 = isV6Scheme(scheme);
  const xun = isXunScheme(scheme);
  const colors = xun
    ? {
        ...palette,
        soft: '#e6edf3',
        text: '#172333',
        secondaryText: '#748293',
        border: '#e5ebf1',
        shadow: 'rgba(38,58,80,0.06)',
      }
    : scheme === 'auth'
    ? appearance === 'light'
      ? {
          ...palette,
          ...workspaceColors,
          input: workspaceColors.surface,
          mint: workspaceColors.text,
        }
      : { ...palette, mint: palette.text }
    : palette;
  return {
    scheme,
    colors,
    accent: xun ? '#008f95' : colors.mint,
    v6,
    xun,
  };
}
