import React, { createContext, useContext, useMemo } from 'react';
import type { Appearance, ThemeColors } from '../theme';
import { paletteForScheme, type ThemeScheme } from './tokens';

type Theme = {
  scheme: ThemeScheme;
  appearance: Appearance;
  palette: ThemeColors;
};

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({
  scheme,
  appearance,
  children,
}: Pick<Theme, 'scheme' | 'appearance'> & { children: React.ReactNode }) {
  const theme = useMemo(
    () => ({
      scheme,
      appearance,
      palette: paletteForScheme(scheme, appearance),
    }),
    [scheme, appearance],
  );
  return (
    <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
  );
}

export function useOptionalTheme() {
  return useContext(ThemeContext);
}

export function useTheme() {
  const theme = useOptionalTheme();
  if (!theme) throw new Error('useTheme must be used inside ThemeProvider');
  return theme;
}
