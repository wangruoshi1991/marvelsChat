import React from 'react';
import { StyleSheet, Text } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { BottomBar } from '../src/shared/ui';
import { semanticColors, palettes, spaces } from '../src/shared/theme/tokens';
import { ThemeProvider } from '../src/shared/theme/ThemeProvider';

jest.mock('../src/services/native/MiaoxunBarMaterialNativeComponent', () => ({
  __esModule: true,
  default: require('react-native').View,
}));

test('immersive mode overrides light appearance and floating tabs remain selectable', () => {
  const onSelectTab = jest.fn();
  let tree!: Renderer.ReactTestRenderer;
  const bar = (isFloating: boolean) => (
    <ThemeProvider scheme="miao" appearance="light">
      <BottomBar
        selectedTab="agents"
        onSelectTab={onSelectTab}
        palette={palettes.light}
        language="zh"
        isFloating={isFloating}
        isImmersive
      />
    </ThemeProvider>
  );
  act(() => {
    tree = Renderer.create(bar(false));
  });
  const style = () =>
    StyleSheet.flatten(
      tree.root.findByProps({ testID: 'bottom-bar' }).props.style,
    );
  expect(style().backgroundColor).toBe(semanticColors.dark.raisedSurface);
  expect(
    StyleSheet.flatten(tree.root.findAllByType(Text)[0].props.style).color,
  ).toBe(semanticColors.dark.bodyText);
  act(() => tree.update(bar(true)));
  expect(style().marginHorizontal).toBe(spaces.space16);
  expect(style().marginBottom).toBeGreaterThanOrEqual(spaces.space12);
  const tabs = tree.root.findAll(
    node =>
      node.props.accessibilityRole === 'tab' &&
      typeof node.props.onPress === 'function' &&
      typeof node.type !== 'string',
  );
  expect(tabs.map(t => t.props.accessibilityState.selected)).toEqual([
    true,
    false,
    false,
  ]);
  act(() => tabs.forEach(t => t.props.onPress()));
  expect(onSelectTab.mock.calls).toEqual([
    ['agents'],
    ['messages'],
    ['station'],
  ]);
  act(() => tree.unmount());
});
