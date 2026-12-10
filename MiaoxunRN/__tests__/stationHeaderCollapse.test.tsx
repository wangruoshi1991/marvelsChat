import React, { useEffect } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import {
  getAnimatedStyle,
  makeMutable,
  type SharedValue,
} from 'react-native-reanimated';
import type { getAnimatedStyle as getNativeAnimatedStyle } from 'react-native-reanimated/lib/typescript/jestUtils/index.native';
import ReactTestRenderer from 'react-test-renderer';

import { Avatar3DViewer } from '../src/features/station/Avatar3DViewer';
import { StationProfileHeader } from '../src/features/station/StationHeader';
import { palettes } from '../src/shared/theme';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 400, height: 800, scale: 3, fontScale: 1 }),
}));

const copyFriendCode = jest.fn();
const openLocation = jest.fn();
const stageMounted = jest.fn();
const stageUnmounted = jest.fn();
const longBio = '一段用于验证较长简介折叠行为的内容。'.repeat(12);

function StageFixture() {
  useEffect(() => {
    stageMounted();
    return stageUnmounted;
  }, []);
  return <View testID="station-header-stage" />;
}

function header(
  collapseProgress: SharedValue<number>,
  stage = <StageFixture />,
) {
  return (
    <StationProfileHeader
      avatarConfig={{}}
      avatarText="妙"
      bio={longBio}
      identityTags={['上海', '中文 / English']}
      collapseProgress={collapseProgress}
      language="zh"
      locationLabel="上海"
      nickname="测试昵称"
      onCopyFriendCode={copyFriendCode}
      onOpenLocation={openLocation}
      palette={palettes.light}
      presenceStatus="online"
      renderUserAvatar={() => <View testID="station-header-user-avatar" />}
      stage={stage}
      friendCode="0900000000000001"
    />
  );
}

// Jest loads Reanimated's native helper while tsc sees the web stub.
const readAnimatedStyle =
  getAnimatedStyle as unknown as typeof getNativeAnimatedStyle;
function animatedStyle(
  renderer: ReactTestRenderer.ReactTestRenderer,
  testID: string,
) {
  const node = renderer.root
    .findAllByProps({ testID })
    .find(candidate => candidate.props.jestAnimatedStyle);
  if (!node) throw new Error(`Missing animated test node ${testID}`);
  return readAnimatedStyle(node);
}
const groupHeight = (
  renderer: ReactTestRenderer.ReactTestRenderer,
  testID: string,
) => animatedStyle(renderer, testID).height;

async function updateFrame(apply: () => void) {
  await ReactTestRenderer.act(async () => apply());
  await ReactTestRenderer.act(async () => jest.advanceTimersByTime(17));
}

function measureGroup(
  renderer: ReactTestRenderer.ReactTestRenderer,
  testID: string,
  height: number,
) {
  const content = renderer.root.findByProps({ testID: `${testID}-content` });
  content.props.onLayout({
    nativeEvent: { layout: { height, width: 200, x: 0, y: 0 } },
  });
}

describe('station profile collapse', () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  let collapseProgress: SharedValue<number>;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    collapseProgress = makeMutable(0);
  });

  afterEach(async () => {
    await ReactTestRenderer.act(async () => renderer?.unmount());
    renderer = undefined;
    jest.useRealTimers();
  });

  it('keeps the expanded profile content and 3D stage mounted as one instance', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(header(collapseProgress));
    });

    const texts = renderer!.root
      .findAllByType(Text)
      .map(node => node.props.children);
    expect(texts).toContain('我的信息');
    expect(texts).toContain('测试昵称');
    expect(texts).toContain('0900000000000001');
    const aiId = renderer!.root.findByProps({ testID: 'station-ai-id' });
    expect(aiId.props.accessibilityLabel).toBe('复制 AI ID 0900000000000001');
    expect(aiId.findAllByType(Text)[0].props.children[0]).toBe('AI ID: ');
    expect(StyleSheet.flatten(aiId.props.style).borderRadius).toBeUndefined();
    aiId.props.onPress();
    expect(copyFriendCode).toHaveBeenCalledTimes(1);
    expect(texts).toContain(longBio);
    expect(texts).toContain('上海');
    expect(texts).toContain('中文 / English');
    expect(
      renderer!.root.findByProps({ testID: 'station-profile-tags' }),
    ).toBeTruthy();
    expect(
      StyleSheet.flatten(
        renderer!.root.findByProps({ testID: 'station-profile-main-row' }).props
          .style,
      ).alignItems,
    ).toBe('center');
    expect(stageMounted).toHaveBeenCalledTimes(1);
    expect(stageUnmounted).not.toHaveBeenCalled();
  });

  it('clips measured long details continuously, hides controls when collapsed, and restores them on reverse scroll', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(header(collapseProgress));
    });

    await updateFrame(() => {
      measureGroup(renderer!, 'station-profile-kicker', 24);
      measureGroup(renderer!, 'station-profile-details', 224);
    });

    const collapsedDetails = () =>
      renderer!.root.findByProps({ testID: 'station-profile-details' });
    const name = () =>
      renderer!.root.findByProps({ testID: 'station-profile-name' });
    const nicknameText = () => name().props.children;

    await updateFrame(() => {
      collapseProgress.value = 0.25;
    });
    expect(groupHeight(renderer!, 'station-profile-kicker')).toBeCloseTo(18);
    expect(groupHeight(renderer!, 'station-profile-details')).toBeCloseTo(168);
    expect(collapsedDetails().props.pointerEvents).toBe('auto');
    expect(collapsedDetails().props.accessibilityElementsHidden).toBe(false);
    expect(nicknameText()).toBe('测试昵称');

    await updateFrame(() => {
      collapseProgress.value = 0.5;
    });
    expect(groupHeight(renderer!, 'station-profile-kicker')).toBeCloseTo(12);
    expect(groupHeight(renderer!, 'station-profile-details')).toBeCloseTo(112);
    expect(collapsedDetails().props.pointerEvents).toBe('none');
    expect(collapsedDetails().props.accessibilityElementsHidden).toBe(true);
    expect(nicknameText()).toBe('测试昵称');

    await updateFrame(() => {
      collapseProgress.value = 1;
    });
    expect(groupHeight(renderer!, 'station-profile-kicker')).toBe(0);
    expect(groupHeight(renderer!, 'station-profile-details')).toBe(0);
    expect(collapsedDetails().props.pointerEvents).toBe('none');
    expect(collapsedDetails().props.accessibilityElementsHidden).toBe(true);
    expect(collapsedDetails().props.importantForAccessibility).toBe(
      'no-hide-descendants',
    );
    expect(nicknameText()).toBe('测试昵称');
    expect(stageMounted).toHaveBeenCalledTimes(1);
    expect(stageUnmounted).not.toHaveBeenCalled();

    await updateFrame(() => {
      collapseProgress.value = 0;
    });
    expect(groupHeight(renderer!, 'station-profile-details')).toBeCloseTo(224);
    expect(collapsedDetails().props.pointerEvents).toBe('auto');
    expect(collapsedDetails().props.accessibilityElementsHidden).toBe(false);
    expect(nicknameText()).toBe('测试昵称');
  });

  it('waits for a positive natural layout instead of locking initially empty measurements closed', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(header(collapseProgress));
    });

    await updateFrame(() => {
      measureGroup(renderer!, 'station-profile-kicker', 0);
      measureGroup(renderer!, 'station-profile-details', 0);
    });

    expect(groupHeight(renderer!, 'station-profile-kicker')).toBeUndefined();
    expect(groupHeight(renderer!, 'station-profile-details')).toBeUndefined();

    await updateFrame(() => {
      measureGroup(renderer!, 'station-profile-kicker', 24);
      measureGroup(renderer!, 'station-profile-details', 224);
    });

    expect(groupHeight(renderer!, 'station-profile-kicker')).toBe(24);
    expect(groupHeight(renderer!, 'station-profile-details')).toBe(224);
  });

  it('restores full details after a clipped layout reports zero and accepts later text reflow', async () => {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(header(collapseProgress));
    });
    await updateFrame(() => {
      measureGroup(renderer!, 'station-profile-kicker', 24);
      measureGroup(renderer!, 'station-profile-details', 224);
      collapseProgress.value = 1;
    });
    await updateFrame(() => {
      measureGroup(renderer!, 'station-profile-kicker', 0);
      measureGroup(renderer!, 'station-profile-details', 0);
      collapseProgress.value = 0;
    });

    expect(groupHeight(renderer!, 'station-profile-kicker')).toBe(24);
    expect(groupHeight(renderer!, 'station-profile-details')).toBe(224);
    expect(
      renderer!.root.findByProps({ testID: 'station-profile-details' }).props
        .accessibilityElementsHidden,
    ).toBe(false);

    await updateFrame(() => {
      measureGroup(renderer!, 'station-profile-details', 280);
    });
    expect(groupHeight(renderer!, 'station-profile-details')).toBe(280);
    expect(stageMounted).toHaveBeenCalledTimes(1);
    expect(stageUnmounted).not.toHaveBeenCalled();
  });

  it('keeps the compact header geometry at expanded, intermediate and collapsed frames', async () => {
    await updateFrame(() => {
      renderer = ReactTestRenderer.create(header(collapseProgress));
    });
    const measureCard = (width: number) =>
      updateFrame(() =>
        renderer!.root
          .findAllByProps({ testID: 'station-profile-card' })
          .find(node => typeof node.props.onLayout === 'function')!
          .props.onLayout({ nativeEvent: { layout: { width, height: 224 } } }),
      );
    await measureCard(360);
    const card = () => animatedStyle(renderer!, 'station-profile-card');
    const cell = () => animatedStyle(renderer!, 'station-profile-avatar-cell');
    const name = () => animatedStyle(renderer!, 'station-profile-name');
    expect(card()).toMatchObject({
      minHeight: 224,
      borderRadius: 12,
      paddingHorizontal: 18,
      paddingVertical: 12,
    });
    expect(cell()).toMatchObject({ height: 200, borderRadius: 9 });
    expect(cell().width).toBeCloseTo(149.04);
    expect(name()).toMatchObject({ fontSize: 21, letterSpacing: 0 });

    await updateFrame(() => {
      collapseProgress.value = 0.5;
    });
    expect(card()).toMatchObject({
      minHeight: 144,
      borderRadius: 11,
      paddingHorizontal: 15,
      paddingVertical: 10,
    });
    expect(cell()).toMatchObject({ height: 123, borderRadius: 16 });
    expect(cell().width).toBeCloseTo(98.9);
    expect(name()).toMatchObject({ fontSize: 18.5, letterSpacing: -0.15 });

    await updateFrame(() => {
      collapseProgress.value = 1;
    });
    expect(card()).toMatchObject({
      minHeight: 64,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
    });
    expect(cell()).toMatchObject({ width: 46, height: 46, borderRadius: 23 });
    expect(name()).toMatchObject({ fontSize: 16, letterSpacing: -0.3 });

    await measureCard(420);
    expect(cell().width).toBe(46);
    await updateFrame(() => {
      collapseProgress.value = 0;
    });
    expect(cell().width).toBeCloseTo(176.64);
    expect(cell().height).toBe(200);
  });

  it('keeps the loaded WebView instance and model through collapse and reverse scroll', async () => {
    const originalAppState = AppState.currentState;
    AppState.currentState = 'active';
    try {
      await updateFrame(() => {
        renderer = ReactTestRenderer.create(
          header(
            collapseProgress,
            <Avatar3DViewer
              modelId="collapse-test-model"
              token="synthetic-owner"
            />,
          ),
        );
      });
      const webView = () =>
        renderer!.root.findByProps({ testID: 'avatar-webview' });
      const initial = webView();
      const source = initial.props.source;
      const viewerMessage = (type: string) =>
        initial.props.onMessage({
          nativeEvent: { data: JSON.stringify({ type }) },
        });
      await updateFrame(() => {
        viewerMessage('ready');
        viewerMessage('loaded');
      });
      const loadCalls = () =>
        webView().props.injectJavaScript.mock.calls.filter(
          ([script]: [string]) => script.includes('void viewer.load('),
        );
      expect(loadCalls()).toHaveLength(1);
      for (const progress of [0.25, 0.5, 1, 0.5, 0]) {
        await updateFrame(() => {
          collapseProgress.value = progress;
        });
        expect(webView()).toBe(initial);
        expect(webView().props.source).toEqual(source);
        expect(loadCalls()).toHaveLength(1);
        expect(
          renderer!.root.findAllByProps({ testID: 'avatar3d-viewer-loading' }),
        ).toHaveLength(0);
      }
    } finally {
      AppState.currentState = originalAppState;
    }
  });
});
