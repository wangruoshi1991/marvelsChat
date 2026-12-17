/// <reference types="node" />

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { secondFloorTheme } from '../src/features/second-floor/secondFloorTheme';
import { siteDocumentTheme } from '../src/features/site-document/siteDocumentTheme';
import {
  isLightPalette,
  type Appearance,
  type ThemeColors,
} from '../src/shared/theme';
import { resolveMessagePalette } from '../src/features/messages/messagePalette';
import { resolveStationColors } from '../src/features/station/stationTheme';
import {
  fontSizes,
  lineHeights,
  paletteForScheme,
  radii,
  semanticColors,
  spaces,
  spacing,
  workspaceTokens,
  type ThemeScheme,
} from '../src/shared/theme/tokens';
import { workspacePalette } from '../src/shared/workspacePalette';

const appearances: Appearance[] = ['light', 'dark'];
const schemes: ThemeScheme[] = [
  'miao',
  'xun',
  'xunV3',
  'floor',
  'station',
  'auth',
];

it('keeps Swift snapshot colors identical to both semantic palettes', () => {
  const swift = readFileSync(
    resolve(__dirname, '../ios/MiaoxunRN/Features/ThreadList/ThreadCell.swift'),
    'utf8',
  );
  const fields = swift.match(/struct ThreadListTheme\b[^{]*\{([^}]+)\}/)?.[1];
  expect(fields).toBeDefined();
  const roles = Array.from(
    (fields ?? '').matchAll(/@ThreadColor\s+var\s+(\w+)\s*:/g),
    match => match[1],
  ).sort();
  expect(roles).toHaveLength(11);
  for (const appearance of appearances) {
    expect(Object.keys(semanticColors[appearance]).sort()).toEqual(roles);
  }
});

it('pairs each font size with a line height and exposes the design scales', () => {
  expect(Object.keys(lineHeights)).toEqual(Object.keys(fontSizes));
  for (const key of Object.keys(fontSizes) as (keyof typeof fontSizes)[]) {
    expect(lineHeights[key]).toBeGreaterThan(fontSizes[key]);
  }
  expect(spaces).toEqual({
    space4: 4,
    space8: 8,
    space12: 12,
    space16: 16,
    space24: 24,
    space32: 32,
  });
  expect(radii).toEqual({ radius4: 4, radius8: 8, radius12: 12, radius20: 20 });
});

// Captured from the legacy palettes before the scheme lookup was introduced.
const base: Record<Appearance, Omit<ThemeColors, 'scheme'>> = {
  light: {
    variant: 'productLight',
    background: '#E6F4F0',
    surface: '#FFFFFF',
    soft: '#E9F6F2',
    text: '#000000',
    secondaryText: 'rgba(0,0,0,0.60)',
    border: '#D6EDE7',
    shadow: 'rgba(0,0,0,0.04)',
    mint: '#097363',
    rose: '#f2576b',
    sun: '#f5c449',
    input: '#FFFFFF',
  },
  dark: {
    variant: 'productDark',
    background: '#0e100f',
    surface: '#202321',
    soft: '#303733',
    text: '#f0f6f0',
    secondaryText: '#c2ccc2',
    border: 'rgba(255,255,255,0.16)',
    shadow: 'rgba(0,0,0,0.42)',
    mint: '#2ead85',
    rose: '#f2576b',
    sun: '#f5c449',
    input: '#0e100f',
  },
};

const v6 = {
  variant: 'v6' as const,
  background: '#11121e',
  surface: '#292e3f',
  soft: '#202636',
  text: '#f6f7fa',
  secondaryText: '#a4a8b5',
  border: 'rgba(255,255,255,0.075)',
  shadow: 'rgba(0,0,0,0.32)',
  mint: '#00c7cb',
  input: '#151a28',
};

const xun = {
  variant: 'xun' as const,
  background: '#f3f6f9',
  surface: '#ffffff',
  soft: '#e7edf3',
  text: '#171722',
  secondaryText: '#666666',
  border: '#ced7df',
  shadow: 'rgba(36,62,93,0.13)',
  mint: '#00c7cb',
  rose: '#ff484f',
  sun: '#f5c449',
  input: '#ffffff',
};

const schemeOverrides: Record<ThemeScheme, Partial<ThemeColors>> = {
  miao: v6,
  station: v6,
  xun,
  xunV3: { ...xun, background: '#f4f6f9' },
  floor: xun,
  auth: {},
};

describe.each(appearances)('%s appearance', appearance => {
  it.each(schemes)('keeps every existing role for %s', scheme => {
    expect(paletteForScheme(scheme, appearance)).toStrictEqual({
      ...base[appearance],
      ...schemeOverrides[scheme],
      scheme,
    });
  });
});

it('keeps product, workspace and Xun controls distinct when color values coincide', () => {
  const light = paletteForScheme('auth', 'light');
  const dark = paletteForScheme('auth', 'dark');
  const recolored = { ...light, text: dark.text };
  expect(isLightPalette(recolored)).toBe(true);
  expect(resolveMessagePalette(recolored).scheme).toBe('xun');
  expect(resolveStationColors(recolored).isLight).toBe(true);

  const workspace = workspacePalette(recolored);
  expect(workspace.mint).toBe(workspace.text);
  const nested = { ...workspace, text: light.text, mint: light.text };
  expect(resolveMessagePalette(nested)).toBe(nested);
  expect(resolveStationColors(nested).accent).toBe(nested.text);
  expect(workspacePalette(nested)).toEqual(nested);

  const floor = {
    ...paletteForScheme('floor', 'dark'),
    background: dark.background,
  };
  expect(isLightPalette(floor)).toBe(true);
  expect(resolveStationColors(floor).accent).toBe(floor.mint);
  expect(isLightPalette({ ...dark, text: light.text })).toBe(false);
});

it('keeps the distinct floor content and workspace roles', () => {
  const floor = paletteForScheme('floor', 'light');
  expect(workspacePalette(floor)).toBe(floor);
  expect(secondFloorTheme('floor', 'light').colors).toStrictEqual({
    ...xun,
    scheme: 'floor',
    soft: '#e6edf3',
    text: '#172333',
    secondaryText: '#748293',
    border: '#e5ebf1',
    shadow: 'rgba(38,58,80,0.06)',
  });
  expect(workspacePalette(paletteForScheme('auth', 'light'))).toStrictEqual({
    ...base.light,
    scheme: 'auth',
    variant: 'workspace',
    text: '#151515',
    secondaryText: '#66666F',
    mint: '#151515',
  });
  expect(workspacePalette(paletteForScheme('auth', 'dark'))).toStrictEqual({
    ...base.dark,
    scheme: 'auth',
    variant: 'workspace',
    mint: '#f0f6f0',
  });
});

it('uses explicit schemes for the distinct second-floor styles', () => {
  const floor = secondFloorTheme('floor', 'dark');
  expect(floor).toMatchObject({
    scheme: 'floor',
    v6: false,
    xun: true,
    accent: '#008f95',
  });
  expect(floor.colors.background).toBe('#f3f6f9');
  expect(secondFloorTheme('miao', 'light')).toStrictEqual({
    scheme: 'miao',
    v6: true,
    xun: false,
    colors: { ...base.light, ...v6, scheme: 'miao' },
    accent: '#00c7cb',
  });
  expect(secondFloorTheme('auth', 'light')).toMatchObject({
    v6: false,
    xun: false,
    accent: '#151515',
    colors: { background: '#E6F4F0', surface: '#FFFFFF', input: '#FFFFFF' },
  });
  expect(secondFloorTheme('auth', 'dark')).toMatchObject({
    v6: false,
    xun: false,
    accent: '#f0f6f0',
    colors: { background: '#0e100f', surface: '#202321', input: '#0e100f' },
  });
});

it('keeps custom site document controls independent of the originating theme', () => {
  const xunV3 = paletteForScheme('xunV3', 'light');
  expect(siteDocumentTheme('clean', xunV3).colors.scheme).toBe('xunV3');
  for (const variant of ['warm', 'gallery', 'portfolio'] as const) {
    expect(siteDocumentTheme(variant, xunV3).colors.scheme).toBe('document');
  }
  expect(siteDocumentTheme('warm', xunV3).colors).toMatchObject({
    soft: '#F1E7DA',
    surface: '#FFFDFA',
  });
});

it('preserves the 28 static sizes including fractional ones', () => {
  expect(Object.values(fontSizes)).toEqual([
    9, 10, 11, 11.5, 12, 13, 14, 15, 15.5, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    25, 26, 28, 30, 32, 34, 46, 48, 49, 120,
  ]);
});

it('keeps spacing, radii, hit area and the existing workspace text roles', () => {
  expect(spacing).toStrictEqual({
    pageX: 18,
    cardRadius: 8,
    bottomBarMinHeight: 70,
  });
  expect(workspaceTokens).toStrictEqual({
    space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 },
    radius: { control: 8, panel: 12 },
    minTouch: 44,
    typography: {
      caption: { fontSize: 12, lineHeight: 18 },
      body: { fontSize: 13, lineHeight: 20 },
      title: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
      heading: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
    },
  });
});
