import { isV6Scheme, isXunScheme } from './theme/schemes';
import { type ThemeColors, workspaceColors } from './theme';

export function workspacePalette(palette: ThemeColors): ThemeColors {
  if (isV6Scheme(palette.scheme) || isXunScheme(palette.scheme)) return palette;
  if (palette.variant !== 'productLight')
    return { ...palette, variant: 'workspace', mint: palette.text };
  return {
    ...palette,
    ...workspaceColors,
    variant: 'workspace',
    input: workspaceColors.surface,
    mint: workspaceColors.text,
  };
}
