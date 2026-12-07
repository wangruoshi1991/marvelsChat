import React from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  DeviceEventEmitter,
  NativeModules,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
} from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { agentWorkspace, workspaceStep } from '../__fixtures__/agentWorkspace';
import { AIAssistProvider } from '../src/features/assist/AIAssistProvider';
import { AgentWorkspaceCard } from '../src/features/workspaces/AgentWorkspaceCard';
import {
  OverlayContent,
  OverlayHost,
  OverlayProvider,
  Sheet,
} from '../src/shared/overlay/OverlayHost';
import { palettes } from '../src/shared/theme';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: require('react-native').View,
}));

const step = workspaceStep({
  goal: '根据真实需求整理专业建议。'.repeat(70),
  summary: '本 Agent 已完成本轮分析，保留完整贡献内容。'.repeat(70),
});
const workspace = agentWorkspace({ steps: [step] });
const detailsLabel = '查看 执行 Agent 详情';
const chatLabel = '打开 Agent 对话';
let renderer: Renderer.ReactTestRenderer;

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  if (renderer) act(() => renderer.unmount());
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const sheet = () => renderer.root.findByType(Sheet);
const panel = () =>
  renderer.root.findByProps({ testID: 'workspace-participant-details' });
const button = (label: string) =>
  renderer.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  )[0];

function expectClosed() {
  expect(
    renderer.root.findAllByProps({ testID: 'workspace-participant-details' }),
  ).toHaveLength(0);
}

async function settleTransition() {
  await act(async () => jest.advanceTimersByTime(600));
}

async function openParticipant() {
  await act(async () => button(detailsLabel).props.onPress());
  await settleTransition();
  expect(panel()).toBeDefined();
}

async function renderCard(onOpenParticipant?: jest.Mock, reduceMotion = false) {
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(reduceMotion);
  const onOpen = jest.fn();
  const card = (active: boolean) => (
    <AIAssistProvider routeKey="miao-participant-test" onAskButler={jest.fn()}>
      <OverlayProvider>
        <OverlayContent>
          <AgentWorkspaceCard
            workspace={workspace}
            token="local-test"
            active={active}
            agents={[]}
            palette={palettes.light}
            language="zh"
            onOpen={onOpen}
            onOpenParticipant={onOpenParticipant}
            grid={false}
          />
        </OverlayContent>
        <OverlayHost />
      </OverlayProvider>
    </AIAssistProvider>
  );
  await act(async () => {
    renderer = Renderer.create(card(true));
  });
  act(() =>
    renderer.root
      .findByProps({ testID: 'miao-card-participants-action' })
      .props.onPress({ stopPropagation: jest.fn() }),
  );
  await openParticipant();
  return {
    onOpen,
    setActive: (active: boolean) =>
      act(async () => renderer.update(card(active))),
  };
}

test('Reduce Motion opens and closes participant details without animating', async () => {
  await renderCard(undefined, true);
  expect(sheet().props.enterDuration).toBe(0);
  expect(sheet().props.exitDuration).toBe(0);
  await act(async () => button('关闭').props.onPress());
  expectClosed();
});

test('participant actions and text are not grouped inside a dismiss button', async () => {
  await renderCard(jest.fn());
  const backdrop = button('关闭 Agent 详情');
  const close = button('关闭');
  const chat = button(chatLabel);
  expect(backdrop).toBeDefined();
  expect(close).toBeDefined();
  expect(chat).toBeDefined();
  expect(
    backdrop.findAll(node => node.props.accessibilityLabel === chatLabel),
  ).toHaveLength(0);
  for (const action of [close, chat]) {
    let parent = action.parent;
    while (parent && parent !== panel()) {
      expect(parent.props.onPress).toBeUndefined();
      expect(parent.props.accessible).not.toBe(true);
      parent = parent.parent;
    }
  }
  const closeStyle = StyleSheet.flatten(close.props.style);
  expect(closeStyle.minHeight ?? closeStyle.height).toBeGreaterThanOrEqual(44);
  expect(closeStyle.minWidth ?? closeStyle.width).toBeGreaterThanOrEqual(44);
});

test('long participant goals and summaries have a bounded scroll reader', async () => {
  await renderCard(jest.fn());
  const readers = panel().findAllByType(ScrollView);
  expect(readers).toHaveLength(1);
  const reader = readers[0];
  expect(reader.props.scrollEnabled).not.toBe(false);
  expect(reader.props.directionalLockEnabled).toBe(true);
  const sheetStyle = StyleSheet.flatten(reader.parent!.props.style);
  expect(sheetStyle.maxHeight).toMatch(/^\d+%$/);
  expect(Number.parseFloat(sheetStyle.maxHeight)).toBeLessThan(100);
  for (const content of [step.goal, step.summary]) {
    const text = reader
      .findAllByType(Text)
      .find(node => node.props.children === content);
    expect(text).toBeDefined();
    expect(text!.props.numberOfLines).toBeUndefined();
  }
  const chat = button(chatLabel);
  expect(reader.findAll(node => node === chat)).toHaveLength(0);
  expect(panel()).toBeDefined();
});

test('backdrop, explicit close, and accessibility escape dismiss without opening a chat', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const onOpenParticipant = jest.fn();
  const { onOpen } = await renderCard(onOpenParticipant);
  for (const label of ['关闭 Agent 详情', '关闭']) {
    await act(async () => button(label).props.onPress());
    expectClosed();
    expect(
      renderer.root.findByProps({ testID: 'overlay-top-sheet' }).props
        .accessibilityElementsHidden,
    ).toBe(true);
    await settleTransition();
    expectClosed();
    await openParticipant();
  }
  const layer = renderer.root.findByProps({ testID: 'overlay-top-sheet' });
  await act(async () => layer.props.onAccessibilityEscape());
  await settleTransition();
  expectClosed();
  expect(onOpenParticipant).not.toHaveBeenCalled();
  expect(onOpen).not.toHaveBeenCalled();
});

test('opening Agent chat preserves the selected real step and closes the sheet', async () => {
  const onOpenParticipant = jest.fn();
  const { onOpen } = await renderCard(onOpenParticipant);
  await act(async () => button(chatLabel).props.onPress());
  expect(onOpenParticipant).toHaveBeenCalledWith(step);
  expect(onOpenParticipant).toHaveBeenCalledTimes(1);
  expect(onOpen).not.toHaveBeenCalled();
  await settleTransition();
  expectClosed();
});

test('the collaboration action remains available when no Agent chat handler exists', async () => {
  const { onOpen } = await renderCard();
  await act(async () => button('查看协作详情').props.onPress());
  expect(onOpen).toHaveBeenCalledTimes(1);
  await settleTransition();
  expectClosed();
});

test('Android Back and Escape only dismiss the active sheet, including during exit', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const removeBackHandler = jest.fn();
  const backHandler = jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation(() => ({ remove: removeBackHandler }));
  const setEscapeOwner = jest.mocked(
    NativeModules.MiaoxunOverlayKeys.setEscapeOwner as (
      owner: string | null,
    ) => void,
  );
  const onOpenParticipant = jest.fn();
  const { onOpen } = await renderCard(onOpenParticipant);
  expect(sheet().props.transition).toBe('slide');
  expect(sheet().props.enterDuration).toBeGreaterThan(0);
  const back = backHandler.mock.lastCall![1];
  const backEvent = { type: 'hardwareBackPress', timeStamp: 0 } as const;
  await act(async () => {
    expect(back(backEvent)).toBe(true);
  });
  expect(renderer.root.findAllByType(Sheet)).toHaveLength(0);
  expect(panel()).toBeDefined();
  await act(async () => {
    expect(back(backEvent)).toBe(true);
  });
  await settleTransition();
  expectClosed();
  expect(removeBackHandler).toHaveBeenCalledTimes(1);

  await openParticipant();
  const owner = setEscapeOwner.mock.lastCall?.[0];
  expect(owner).toEqual(expect.any(String));
  await act(async () => DeviceEventEmitter.emit('miaoxunOverlayEscape', owner));
  await settleTransition();
  expectClosed();
  expect(setEscapeOwner).toHaveBeenLastCalledWith(null);
  expect(onOpenParticipant).not.toHaveBeenCalled();
  expect(onOpen).not.toHaveBeenCalled();
});

test('the reader takes accessibility focus and returns it to its details button', async () => {
  const focus = jest
    .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
    .mockImplementation(() => undefined);
  await renderCard();
  expect(focus).toHaveBeenLastCalledWith(
    expect.objectContaining({
      props: expect.objectContaining({ children: step.goal }),
    }),
    'focus',
  );
  await act(async () => button('关闭').props.onPress());
  await settleTransition();
  expect(focus).toHaveBeenLastCalledWith(
    expect.objectContaining({
      props: expect.objectContaining({ accessibilityLabel: detailsLabel }),
    }),
    'focus',
  );
});

test('a retained card invalidates its previous sheet actions when it becomes inactive', async () => {
  const onOpenParticipant = jest.fn();
  const { setActive } = await renderCard(onOpenParticipant);
  const oldOpenChat = button(chatLabel).props.onPress;
  await setActive(false);
  await act(async () => oldOpenChat());
  await settleTransition();
  expectClosed();

  await setActive(true);
  await openParticipant();
  await act(async () => oldOpenChat());
  expect(panel()).toBeDefined();
  expect(onOpenParticipant).not.toHaveBeenCalled();
  await act(async () => button(chatLabel).props.onPress());
  expect(onOpenParticipant).toHaveBeenCalledTimes(1);
  expect(onOpenParticipant).toHaveBeenCalledWith(step);
});
