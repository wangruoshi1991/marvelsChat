import React from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import type { getAnimatedStyle as getNativeAnimatedStyle } from 'react-native-reanimated/lib/typescript/jestUtils/index.native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { createMiaoCardDrag, swipeMiaoCard } from '../__fixtures__/miaoCardPan';
import { AIAssistProvider } from '../src/features/assist/AIAssistProvider';
import { MiaoTaskCard } from '../src/features/miao/MiaoTaskCard';
import { defaultUIPreferences } from '../src/features/ui/uiPreferences';
import { palettes } from '../src/shared/theme';

const readAnimatedStyle =
  getAnimatedStyle as unknown as typeof getNativeAnimatedStyle;

const card = (
  preferences = defaultUIPreferences(),
  active = true,
  onViewStateChange = jest.fn(),
) => (
  <AIAssistProvider routeKey="jitter-review" onAskButler={() => {}}>
    <MiaoTaskCard
      object={{ kind: 'ai-task', id: 'task', title: 'Title' }}
      goal="Task"
      status="running"
      participantIds={[]}
      agents={[]}
      palette={palettes.light}
      language="zh"
      grid={false}
      failed={false}
      onOpen={() => {}}
      openLabel="open"
      uiPreferences={preferences}
      active={active}
      onViewStateChange={onViewStateChange}
      renderState={state => <Text testID="continuity-state">{state}</Text>}
    />
  </AIAssistProvider>
);

let tree: ReactTestRenderer | undefined;
let drag: ReturnType<typeof createMiaoCardDrag>;
const translateX = () => {
  const content = tree!.root
    .findAllByProps({ testID: 'miao-card-animated-content' })
    .find(node => node.props.jestAnimatedStyle)!;
  const transform = readAnimatedStyle(content).transform;
  const offset = Array.isArray(transform) ? transform[0] : undefined;
  if (typeof offset?.translateX !== 'number')
    throw new Error('Miao card has no numeric horizontal translation');
  return offset.translateX;
};
const state = () =>
  tree!.root.findAllByProps({ testID: 'continuity-state' })[0]?.props
    .children ?? 'summary';
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
async function mount(options?: Parameters<typeof card>) {
  await act(async () => {
    tree = create(card(...(options ?? [])));
  });
}

function runDrag(x: number, y = 0, speed = 0) {
  drag = createMiaoCardDrag();
  drag.begin();
  drag.move(Math.sign(x) * 9);
  drag.move(x, y, speed);
}

beforeEach(() => {
  jest.useFakeTimers({
    doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
});

afterEach(async () => {
  drag?.restore();
  await act(async () => tree?.unmount());
  tree = undefined;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('regrabbing a returning card keeps its current offset and uses only new movement for commit', async () => {
  await mount();
  await act(async () => runDrag(-69));
  await wait(17);
  expect(translateX()).toBe(-60);
  await act(async () => drag.release());
  await wait(48);
  const returning = translateX();
  expect(returning).toBeGreaterThan(-60);
  expect(returning).toBeLessThan(0);
  drag.restore();

  await act(async () => runDrag(-74));
  await wait(17);
  expect(translateX()).toBeCloseTo(returning - 65);
  await act(async () => drag.release());
  expect(state()).toBe('summary');
});

test('the stopped spring cannot overwrite a newer drag or its completed transition', async () => {
  await mount();
  await act(async () => {
    runDrag(-49);
    drag.release();
  });
  await wait(32);
  const returning = translateX();
  drag.restore();
  await act(async () => runDrag(-119));
  await wait(880);
  expect(translateX()).toBeCloseTo(returning - 110);
  await act(async () => drag.release());
  expect(state()).toBe('detail');
  await wait(256);
  expect(translateX()).toBe(0);
});

test('a touch that never acquires the native pan leaves the return spring running', async () => {
  await mount();
  await act(async () => {
    runDrag(-69);
    drag.release();
  });
  await wait(32);
  const returning = translateX();
  expect(returning).toBeLessThan(0);
  drag.restore();

  drag = createMiaoCardDrag(false);
  await act(async () => {
    drag.begin();
    drag.move(-12);
  });
  await wait(48);
  expect(drag.activated).toBe(false);
  expect(translateX()).toBeGreaterThan(returning);
  await act(async () => drag.cancel());
  expect(state()).toBe('summary');
});

test.each(['disable', 'unmount'] as const)(
  'a departing drag cannot change the card after %s',
  async ending => {
    const changed = jest.fn();
    await mount([undefined, true, changed]);
    await act(async () => runDrag(-139));
    await wait(17);
    expect(translateX()).toBe(-130);
    if (ending === 'disable') {
      await act(async () => tree!.update(card(undefined, false, changed)));
      await wait(17);
      expect(translateX()).toBe(0);
    } else {
      await act(async () => tree!.unmount());
      tree = undefined;
    }
    await act(async () => drag.release());
    await wait(250);
    expect(changed).not.toHaveBeenCalled();
  },
);

test('a retained inactive card cannot revive a swipe when shown again', async () => {
  await mount();
  await act(async () => runDrag(-139));
  await act(async () => tree!.update(card(undefined, false)));
  await wait(17);
  await act(async () => tree!.update(card()));
  await act(async () => drag.release());
  expect(state()).toBe('summary');
  drag.restore();
  await swipeMiaoCard(-130);
  expect(state()).toBe('detail');
});

test('same card rerender during active drag keeps displacement accumulated', async () => {
  await mount();
  await act(async () => runDrag(-139));
  await wait(17);
  expect(translateX()).toBe(-130);
  await act(async () => tree!.update(card()));
  await act(async () => drag.move(-144));
  await wait(17);
  expect(translateX()).toBe(-135);
});

test('preference refresh only changes the distance threshold for the next finger', async () => {
  await mount();
  await act(async () => runDrag(-139));
  const refreshed = defaultUIPreferences();
  refreshed.gestures['miao.taskCard.detailsSwipe']!.distance = 200;
  await act(async () => tree!.update(card(refreshed)));
  await act(async () => {
    drag.move(-144);
    drag.release();
  });
  expect(state()).toBe('detail');
  drag.restore();
  await swipeMiaoCard(135);
  expect(state()).toBe('detail');
  await swipeMiaoCard(205);
  expect(state()).toBe('summary');
});

test('vertical reading stays with the feed when the finger drifts horizontally', async () => {
  await mount();
  drag = createMiaoCardDrag();
  await act(async () => {
    drag.begin();
    drag.move(5, 25);
    drag.move(100, 30);
    drag.release();
  });
  expect(drag.activated).toBe(false);
  expect(translateX()).toBe(0);
  expect(state()).toBe('summary');
  drag.restore();
  expect(await swipeMiaoCard(-130)).toBe(true);
  expect(state()).toBe('detail');
});

test('the configured fast-swipe threshold uses points per millisecond and the signed direction', async () => {
  await mount();
  await swipeMiaoCard(-30, 0, -349);
  expect(state()).toBe('summary');
  await swipeMiaoCard(-30, 0, 350);
  expect(state()).toBe('summary');
  await swipeMiaoCard(-30, 0, -350);
  expect(state()).toBe('detail');
});
