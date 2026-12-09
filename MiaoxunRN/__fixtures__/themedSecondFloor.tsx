import React from 'react';
import { SecondFloorScreen } from '../src/features/second-floor/SecondFloorScreen';
import { ThemeProvider } from '../src/shared/theme/ThemeProvider';
import type { Appearance } from '../src/shared/theme';
import type { ThemeScheme } from '../src/shared/theme/tokens';

export function ThemedSecondFloor({
  scheme,
  appearance = 'light',
  ...props
}: React.ComponentProps<typeof SecondFloorScreen> & {
  scheme: ThemeScheme;
  appearance?: Appearance;
}) {
  return (
    <ThemeProvider scheme={scheme} appearance={appearance}>
      <SecondFloorScreen {...props} />
    </ThemeProvider>
  );
}
