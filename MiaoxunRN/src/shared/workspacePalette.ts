import { isV6Scheme, isXunScheme } from './theme/schemes';
import { ThemeColors, palettes, workspaceColors } from './theme';

export function workspacePalette(palette: ThemeColors): ThemeColors {
  if (isV6Scheme(palette.scheme) || isXunScheme(palette.scheme)) return palette;
  if (palette.text !== palettes.light.text)
    return { ...palette, mint: palette.text };
  return {
    ...palette,
    ...workspaceColors,
    input: workspaceColors.surface,
    mint: workspaceColors.text,
  };
}
