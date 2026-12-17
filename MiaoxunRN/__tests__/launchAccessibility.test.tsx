import React from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import {
  getAnimatedStyle,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import type { getAnimatedStyle as getNativeAnimatedStyle } from 'react-native-reanimated/lib/typescript/jestUtils/index.native';
import TestRenderer, { act } from 'react-test-renderer';
import { LaunchAnimation } from '../src/app/LaunchAnimation';
import { palettes } from '../src/shared/theme';
import { SegmentedControl } from '../src/shared/ui';

jest.mock('react-native-reanimated', () => {
  const reanimated = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...reanimated,
    withDelay: jest.fn(reanimated.withDelay),
    withTiming: jest.fn(reanimated.withTiming),
  };
});

const launchProps = {
  palette: palettes.light,
  language: 'zh',
  showIntro: true,
  isRestoring: true,
  onDismiss: jest.fn(),
} as const;
let renderer: TestRenderer.ReactTestRenderer | undefined;
// The runtime exposes the native animated-style reader in Jest.
const readAnimatedStyle =
  getAnimatedStyle as unknown as typeof getNativeAnimatedStyle;
const animatedStyle = (testID: string) =>
  readAnimatedStyle(
    renderer!.root
      .findAllByProps({ testID })
      .find(node => node.props.jestAnimatedStyle)!,
  );
const lineIds = [0, 1, 2].map(index => `launch-line-${index}`);
const opacity = (id: string) => Number(animatedStyle(id).opacity ?? 1);
const lineOpacities = () => lineIds.map(opacity);
const advance = (duration: number) =>
  act(async () => jest.advanceTimersByTime(duration));

beforeEach(() => {
  jest.clearAllMocks();
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = undefined;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('launch waits for the system preference, stops motion on change and ignores a stale initial read', async () => {
  jest.useFakeTimers();
  let finishRead!: (value: boolean) => void;
  const initial = new Promise<boolean>(resolve => {
    finishRead = resolve;
  });
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockReturnValue(initial);
  const remove = jest.fn();
  const subscribe = jest.fn().mockReturnValue({ remove });
  jest
    .spyOn(AccessibilityInfo, 'addEventListener')
    .mockImplementation(subscribe);
  await act(async () => {
    renderer = TestRenderer.create(<LaunchAnimation {...launchProps} />);
  });
  const change = subscribe.mock.calls.find(
    ([event]) => event === 'reduceMotionChanged',
  )![1] as (value: boolean) => void;
  expect(withTiming).not.toHaveBeenCalled();
  expect(lineOpacities()).toEqual([0, 0, 0]);
  await act(async () => change(true));
  await act(async () => finishRead(false));
  await advance(17);
  expect(lineOpacities()).toEqual([1, 1, 1]);
  expect(withTiming).not.toHaveBeenCalled();

  await act(async () => change(false));
  expect(jest.mocked(withDelay).mock.calls.map(([delay]) => delay)).toEqual([
    100, 410, 720,
  ]);
  expect(
    jest
      .mocked(withTiming)
      .mock.calls.map(([target, config]) => [target, config?.duration]),
  ).toEqual([
    [1, 440],
    [1, 440],
    [1, 440],
  ]);
  await advance(480);
  expect(lineOpacities()[1]).toBeGreaterThan(0);
  expect(lineOpacities()[1]).toBeLessThan(1);
  await act(async () => change(true));
  await advance(17);
  expect(lineOpacities()).toEqual([1, 1, 1]);
  await advance(1000);
  expect(lineOpacities()).toEqual([1, 1, 1]);
  expect(
    renderer!.root
      .findAllByType(Text)
      .some(node => node.props.children === '正在同步真实账号空间'),
  ).toBe(true);
  await act(async () => renderer!.unmount());
  renderer = undefined;
  expect(remove).toHaveBeenCalledTimes(1);
});

test('adjacent launch lines fade and drift into place at the same time', async () => {
  jest.useFakeTimers();
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  await act(async () => {
    renderer = TestRenderer.create(<LaunchAnimation {...launchProps} />);
  });
  await advance(80);
  expect(lineOpacities()).toEqual([0, 0, 0]);
  const expectOverlap = (left: number, right: number) => {
    const [first, second] = [opacity(lineIds[left]), opacity(lineIds[right])];
    expect(second).toBeGreaterThan(0);
    expect(first).toBeGreaterThan(second);
    expect(first).toBeLessThan(1);
    const transform = animatedStyle(lineIds[right]).transform;
    expect(transform).toEqual([{ translateY: expect.any(Number) }]);
    const translateY = (transform as [{ translateY: number }])[0].translateY;
    expect(translateY).toBeGreaterThan(0);
    expect(translateY).toBeLessThan(6);
  };
  await advance(400);
  expectOverlap(0, 1);
  expect(lineOpacities()[2]).toBe(0);
  await advance(310);
  expect(lineOpacities()[0]).toBe(1);
  expectOverlap(1, 2);
  await advance(440);
  expect(lineOpacities()).toEqual([1, 1, 1]);
  for (const id of lineIds)
    expect(animatedStyle(id).transform).toEqual([{ translateY: 0 }]);
});

test('the extended restore status stays static even when system motion is enabled', async () => {
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  await act(async () => {
    renderer = TestRenderer.create(
      <LaunchAnimation {...launchProps} showIntro={false} />,
    );
  });
  const lines = lineIds.map(
    testID => renderer!.root.findAllByProps({ testID })[0].props.children,
  );
  expect(lines).toEqual(['妙讯，', '与你一起成长的', '数字身份']);
  expect(lineOpacities()).toEqual([1, 1, 1]);
  expect(
    renderer!.root.findAllByProps({
      accessibilityRole: 'header',
      accessibilityLabel: '妙讯，与你一起成长的数字身份',
    }).length,
  ).toBeGreaterThan(0);
  expect(
    renderer!.root
      .findAllByType(Text)
      .some(node => node.props.children === '正在同步真实账号空间'),
  ).toBe(true);
  expect(withTiming).not.toHaveBeenCalled();
});

test.each([false, true, null])(
  'dismisses after the restore ends with reduced motion set to %s',
  async reduced => {
    jest.useFakeTimers();
    const preference =
      reduced === null
        ? new Promise<boolean>(() => undefined)
        : Promise.resolve(reduced);
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockReturnValue(preference);
    const onDismiss = jest.fn();
    await act(async () => {
      renderer = TestRenderer.create(
        <LaunchAnimation
          {...launchProps}
          showIntro={false}
          onDismiss={onDismiss}
        />,
      );
    });
    expect(onDismiss).not.toHaveBeenCalled();
    await act(async () => {
      renderer!.update(
        <LaunchAnimation
          {...launchProps}
          showIntro={false}
          isRestoring={false}
          onDismiss={onDismiss}
        />,
      );
    });
    if (reduced !== false) {
      expect(withTiming).not.toHaveBeenCalled();
    } else {
      expect(onDismiss).not.toHaveBeenCalled();
      expect(withTiming).toHaveBeenCalledWith(
        0,
        expect.objectContaining({ duration: 240 }),
        expect.any(Function),
      );
      await advance(110);
      expect(opacity('launch-overlay')).toBeLessThan(1);
      expect(opacity('launch-overlay')).toBeGreaterThan(0);
      await advance(110);
      expect(onDismiss).not.toHaveBeenCalled();
      await advance(80);
      expect(opacity('launch-overlay')).toBe(0);
    }
    expect(onDismiss).toHaveBeenCalledTimes(1);
    await advance(300);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  },
);

test('a returning restore pauses dismissal at its current opacity and an unmount clears the next fade', async () => {
  jest.useFakeTimers();
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  const onDismiss = jest.fn();
  const screen = (isRestoring: boolean) => (
    <LaunchAnimation
      {...launchProps}
      showIntro={false}
      isRestoring={isRestoring}
      onDismiss={onDismiss}
    />
  );
  await act(async () => {
    renderer = TestRenderer.create(screen(true));
  });
  await act(async () => renderer!.update(screen(false)));
  await advance(100);
  const fadedOpacity = opacity('launch-overlay');
  expect(fadedOpacity).toBeGreaterThan(0);
  expect(fadedOpacity).toBeLessThan(1);

  await act(async () => renderer!.update(screen(true)));
  await advance(360);
  expect(opacity('launch-overlay')).toBeCloseTo(fadedOpacity);
  expect(onDismiss).not.toHaveBeenCalled();

  await act(async () => renderer!.update(screen(false)));
  await advance(60);
  expect(opacity('launch-overlay')).toBeLessThan(fadedOpacity);
  await act(async () => renderer!.unmount());
  renderer = undefined;
  await advance(360);
  expect(onDismiss).not.toHaveBeenCalled();
});

test('each segment announces its radio state and selection follows activation', () => {
  function Example() {
    const [value, setValue] = React.useState('light');
    return (
      <SegmentedControl
        palette={palettes.light}
        value={value}
        options={[
          { label: '浅色', value: 'light' },
          { label: '深色', value: 'dark' },
        ]}
        onChange={setValue}
      />
    );
  }
  act(() => {
    renderer = TestRenderer.create(<Example />);
  });
  const options = () =>
    renderer!.root
      .findAllByProps({ accessibilityRole: 'radio' })
      .filter(node => typeof node.props.onPress === 'function');
  expect(
    renderer!.root.findAllByProps({ accessibilityRole: 'radiogroup' }).length,
  ).toBeGreaterThan(0);
  expect(options().map(node => node.props.accessibilityRole)).toEqual([
    'radio',
    'radio',
  ]);
  expect(options().map(node => node.props.accessibilityState.checked)).toEqual([
    true,
    false,
  ]);
  act(() => options()[1].props.onPress());
  expect(options().map(node => node.props.accessibilityState.checked)).toEqual([
    false,
    true,
  ]);
});
