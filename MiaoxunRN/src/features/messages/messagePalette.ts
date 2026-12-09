import { isV6Scheme, isXunScheme } from '../../shared/theme/schemes';
import { ThemeColors, palettes } from '../../shared/theme';
import { xunPalette } from '../../shared/xunPalette';

export function resolveMessagePalette(palette: ThemeColors): ThemeColors {
  if (isV6Scheme(palette.scheme) || isXunScheme(palette.scheme)) return palette;
  if (palette.text !== palettes.light.text) {
    return palette;
  }

  return xunPalette(palette);
}
