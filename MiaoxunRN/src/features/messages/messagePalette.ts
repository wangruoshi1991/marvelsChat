import type { ThemeColors } from '../../shared/theme';
import { paletteForScheme } from '../../shared/theme/tokens';

export function resolveMessagePalette(palette: ThemeColors): ThemeColors {
  return palette.variant === 'productLight'
    ? paletteForScheme('xun', 'light')
    : palette;
}
