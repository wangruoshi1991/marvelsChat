export type ThemeScheme =
  | 'miao'
  | 'xun'
  | 'xunV3'
  | 'floor'
  | 'station'
  | 'auth';

export type ThemeColorScheme = ThemeScheme | 'document';

export function isV6Scheme(scheme: ThemeColorScheme): boolean {
  return scheme === 'miao' || scheme === 'station';
}

export function isXunScheme(scheme: ThemeColorScheme): boolean {
  return scheme === 'xun' || scheme === 'xunV3' || scheme === 'floor';
}
