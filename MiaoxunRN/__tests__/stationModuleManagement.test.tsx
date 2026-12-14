import React from 'react';
import { AccessibilityInfo, Alert, Text, TextInput } from 'react-native';
import {
  GestureStateManager,
  type GestureTouchEvent,
  type PanGesture,
  PointerType,
  State,
} from 'react-native-gesture-handler';
import {
  createGestureController,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle } from 'react-native-reanimated';
import type { getAnimatedStyle as getNativeAnimatedStyle } from 'react-native-reanimated/lib/typescript/jestUtils/index.native';
import ReactTestRenderer from 'react-test-renderer';

import { StationContentListScreen } from '../src/features/station/StationContentListScreen';
import { StationAgentsPanel } from '../src/features/station/StationAgentsPanel';
import { AgentList } from '../src/features/station/StationAgentCards';
import { StationCreateSheet } from '../src/features/station/StationCreateSheet';
import { StationVisibilityRow } from '../src/features/station/StationContentEditorUi';
import * as stationMediaPicker from '../src/services/stationMediaPicker';
import {
  AIPartnerGrid,
  DiaryComicGrid,
  StationModule,
} from '../src/features/station/StationHomeModules';
import { styles } from '../src/shared/styles';
import { palettes } from '../src/shared/theme';
import { v6Palette } from '../src/shared/v6Palette';
import {} from '../src/features/session/sessionDefaults';

const diaryEntry = {
  id: 'diary-1',
  userId: 'user-1',
  title: '今天的日记',
  body: '今天完成了新的小站交互。',
  mood: 'calm',
  visibility: 'private' as const,
  source: 'manual' as const,
  createdAt: '2026-08-12T08:00:00.000Z',
  updatedAt: '2026-08-12T09:00:00.000Z',
};

const diaryTarget = { kind: 'diary', id: diaryEntry.id };
const diaryList = (onOpen: jest.Mock, onEdit: jest.Mock) => (
  <StationContentListScreen
    albums={[]}
    diaryEntries={[diaryEntry]}
    kind="diary"
    language="zh"
    mediaAssets={[]}
    onBack={jest.fn()}
    onCreate={jest.fn()}
    onOpen={onOpen}
    onEdit={onEdit}
    palette={palettes.light}
    token="token"
  />
);

const readAnimatedStyle =
  getAnimatedStyle as unknown as typeof getNativeAnimatedStyle;
const rowTransform = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  readAnimatedStyle(
    renderer.root
      .findAllByProps({ testID: `station-content-swipe-row-${diaryEntry.id}` })
      .find(node => node.props.jestAnimatedStyle)!,
  ).transform;

function contentGesture() {
  const gestureId = `station-content-swipe-${diaryEntry.id}`;
  const gesture = getByGestureTestId(gestureId) as PanGesture;
  const { jsEventHandler } = gesture.detectorCallbacks;
  if (!jsEventHandler) throw new Error('Station swipe handler is unavailable');
  const controller = createGestureController(gestureId);
  let active = false;
  const activation = jest
    .spyOn(GestureStateManager, 'activate')
    .mockImplementation(() => {
      active = true;
      controller.activate();
    });
  const sendTouch = (
    eventType: GestureTouchEvent['eventType'],
    x: number,
    y: number,
  ) => {
    const point = { id: 1, x, y, absoluteX: 190 + x, absoluteY: 170 + y };
    jsEventHandler({
      handlerTag: gesture.handlerTag,
      numberOfTouches: 1,
      state: active ? State.ACTIVE : State.BEGAN,
      eventType,
      allTouches: [point],
      changedTouches: [point],
      pointerType: PointerType.TOUCH,
    });
  };
  return {
    activation,
    begin() {
      activation.mockClear();
      controller.begin({ absoluteX: 190, absoluteY: 170 });
      sendTouch(1, 0, 0);
    },
    move(dx: number, dy: number, velocityX = 0) {
      sendTouch(2, dx, dy);
      if (active)
        controller.update({
          absoluteX: 190 + dx,
          absoluteY: 170 + dy,
          numberOfPointers: 1,
          velocityX,
        });
    },
    end: () => controller.end(),
    cancel: () => controller.cancel(),
  };
}

const time = (ms: number) =>
  ReactTestRenderer.act(async () => jest.advanceTimersByTime(ms));

describe('station module management', () => {
  it('does not render placeholder diary cards for missing entries', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <DiaryComicGrid
          entries={[]}
          language="zh"
          onOpenEntry={jest.fn()}
          palette={palettes.light}
        />,
      );
    });

    expect(renderer!.root.findByProps({ children: '暂无日记' })).toBeTruthy();
    expect(
      renderer!.root.findAllByProps({ style: styles.stationComicCoverCard }),
    ).toHaveLength(0);

    await ReactTestRenderer.act(() => renderer!.unmount());
  });

  it('keeps an odd AI partner on the left instead of stretching it', async () => {
    const ownedAgents = ['one', 'two', 'three'].map(id => ({
      id,
      name: id,
      description: `${id} description`,
      enabled: true,
      identity: {
        avatarKind: 'agent-mark' as const,
        mark: id.slice(0, 1).toUpperCase(),
        shape: 'circle' as const,
        colors: {
          background: '#123456',
          foreground: '#ffffff',
          accent: '#36d4a4',
        },
      },
    }));
    const registeredAgents = ownedAgents.map(agent => ({
      key: agent.id,
      name: agent.name,
      version: '1.0.0',
      category: 'test',
      description: agent.description,
      capabilities: [],
      permissions: ['agents:invoke'],
      identity: agent.identity,
      status: 'registered' as const,
    }));
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <AIPartnerGrid
          agents={registeredAgents}
          language="zh"
          onOpenAgentThread={jest.fn()}
          ownedAgents={ownedAgents as never}
          palette={palettes.light}
        />,
      );
    });

    expect(
      renderer!.root.findByProps({ accessibilityLabel: 'one' }),
    ).toBeTruthy();
    expect(
      renderer!.root.findByProps({ accessibilityLabel: 'two' }),
    ).toBeTruthy();
    expect(
      renderer!.root.findByProps({ accessibilityLabel: 'three' }),
    ).toBeTruthy();
    expect(styles.stationAIPartnerTile.flexGrow).toBe(0);

    await ReactTestRenderer.act(() => renderer!.unmount());
  });

  it('keeps agent, create, and more actions independent', async () => {
    const onAgentAction = jest.fn();
    const onCreate = jest.fn();
    const onMore = jest.fn();
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <StationModule
          action="添加"
          agentAction="漫画日记 Agent"
          moreLabel="更多日记"
          onAction={onCreate}
          onAgentAction={onAgentAction}
          onMore={onMore}
          palette={palettes.light}
          title="个人日记"
        >
          <Text>内容</Text>
        </StationModule>,
      );
    });

    await ReactTestRenderer.act(() => {
      renderer!.root
        .findByProps({ accessibilityLabel: '添加' })
        .props.onPress();
      renderer!.root
        .findByProps({ accessibilityLabel: '更多日记' })
        .props.onPress();
      renderer!.root
        .findByProps({ accessibilityLabel: '漫画日记 Agent' })
        .props.onPress();
    });

    expect(onAgentAction).toHaveBeenCalledTimes(1);
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onMore).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(() => renderer!.unmount());
  });

  it('keeps Agent chat and removal as independent controls', async () => {
    const confirmation = jest.spyOn(Alert, 'alert');
    const agent = {
      key: 'model-3d',
      name: '3D形象顾问 Agent',
      version: '1.0.0',
      category: 'advisory',
      identity: {
        avatarKind: 'agent-mark' as const,
        mark: '测',
        shape: 'circle' as const,
        colors: {
          background: '#123456',
          foreground: '#ffffff',
          accent: '#abcdef',
        },
      },
      description: '3D advice',
      capabilities: [],
      permissions: [],
      status: 'active',
    };
    const ownedAgent = {
      id: 'model-3d',
      name: agent.name,
      description: agent.description,
      category: agent.category,
      identity: {
        avatarKind: 'agent-mark' as const,
        mark: '测',
        shape: 'circle' as const,
        colors: {
          background: '#123456',
          foreground: '#ffffff',
          accent: '#abcdef',
        },
      },
      enabled: true,
      grantedScopes: [],
    };
    const onOpenAgentThread = jest.fn();
    const onSetAgentEnabled = jest.fn().mockResolvedValue({
      ...ownedAgent,
      enabled: false,
    });
    const onActionMessage = jest.fn();
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <StationAgentsPanel
          agents={[agent]}
          language="zh"
          onActionError={jest.fn()}
          onActionMessage={onActionMessage}
          token="unit-test"
          active
          onOpenAgentThread={onOpenAgentThread}
          onSetAgentEnabled={onSetAgentEnabled}
          ownedAgents={[ownedAgent]}
          products={[]}
          entitlements={[]}
          catalogRevision="test-catalog"
          palette={palettes.light}
        />,
      );
    });

    const open = renderer!.root.findByProps({
      accessibilityLabel: agent.name,
    });
    const remove = renderer!.root.findByProps({
      accessibilityLabel: `移除 ${agent.name}`,
    });
    expect(
      open.findAllByProps({ accessibilityLabel: `移除 ${agent.name}` }),
    ).toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      remove.props.onPress();
    });
    expect(onSetAgentEnabled).not.toHaveBeenCalled();
    expect(confirmation).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => {
      await confirmation.mock.calls[0][2]?.[1].onPress?.();
    });

    expect(onSetAgentEnabled).toHaveBeenCalledWith('model-3d', false, []);
    expect(onOpenAgentThread).not.toHaveBeenCalled();
    expect(onActionMessage).toHaveBeenCalledWith('Agent 已移除');

    await ReactTestRenderer.act(() => open.props.onPress());
    expect(onOpenAgentThread).toHaveBeenCalledWith('model-3d');
    expect(onSetAgentEnabled).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(() => renderer!.unmount());
    confirmation.mockRestore();
  });

  it('renders real Agent information while keeping unavailable profile metrics absent', async () => {
    const onOpenAgentThread = jest.fn();
    const onRemoveAgent = jest.fn();
    const agent = {
      id: 'model-3d',
      name: '3D形象顾问 Agent',
      description: '为真实的形象素材提供准备建议，不会直接生成3D模型。',
      category: 'advisory',
      identity: {
        avatarKind: 'agent-mark' as const,
        mark: '测',
        shape: 'circle' as const,
        colors: {
          background: '#123456',
          foreground: '#ffffff',
          accent: '#abcdef',
        },
      },
      enabled: true,
      grantedScopes: [],
      createdAt: '2026-10-28T08:00:00.000Z',
    };
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <AgentList
          agents={[
            agent,
            { ...agent, id: 'invalid-date', createdAt: 'invalid' },
          ]}
          language="zh"
          onOpenAgentThread={onOpenAgentThread}
          onRemoveAgent={onRemoveAgent}
          palette={v6Palette(palettes.dark)}
          readdAgentIds={new Set(['model-3d'])}
          updatingAgentId={null}
        />,
      );
    });
    const text = renderer!.root
      .findAllByType(Text)
      .map(item => item.props.children)
      .join(' ');
    expect(text).toContain('添加于 2026.10.28');
    expect(text).toContain(agent.description);
    expect(text).toContain('授权范围已变化，当前产品不可授权');
    expect(text).not.toMatch(/NaN|Lv\.|偏好匹配|协作 \d|原创|★|☆/);
    expect(text.match(/添加于 /g)).toHaveLength(1);

    await ReactTestRenderer.act(() => {
      renderer!.root
        .findAllByProps({ accessibilityLabel: `与 ${agent.name} 对话` })[0]
        .props.onPress();
    });
    expect(onOpenAgentThread).toHaveBeenCalledWith('model-3d');
    expect(onRemoveAgent).not.toHaveBeenCalled();
    await ReactTestRenderer.act(() => renderer!.unmount());
  });

  it('renders only the server-provided collaboration count', async () => {
    const agent = {
      id: 'album-manager',
      name: '相册 Agent',
      description: '整理真实相册素材。',
      category: 'media',
      identity: {
        avatarKind: 'agent-mark' as const,
        mark: '相',
        shape: 'circle' as const,
        colors: {
          background: '#123456',
          foreground: '#ffffff',
          accent: '#abcdef',
        },
      },
      enabled: true,
      grantedScopes: [],
      collaborationCount: 3,
      metrics: {
        version: 1,
        completedInteractions: 3,
        level: 1,
        preferenceMatchPercent: null,
        preferenceMatchStatus: 'not_evaluated',
      },
    };
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <AgentList
          agents={[agent]}
          language="zh"
          onOpenAgentThread={jest.fn()}
          onRemoveAgent={jest.fn()}
          palette={palettes.light}
          updatingAgentId={null}
        />,
      );
    });
    const text = renderer!.root
      .findAllByType(Text)
      .map(item => item.props.children)
      .join(' ');
    expect(text).toContain('协作 3 次');
    expect(text).toContain('Lv.1');
    expect(text).not.toContain('偏好匹配');
    await ReactTestRenderer.act(() => renderer!.unmount());
  });

  it('opens the diary on tap and exposes the same edit through accessibility', async () => {
    jest.useFakeTimers({
      doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
    });
    const onOpen = jest.fn();
    const onEdit = jest.fn();
    let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
    try {
      await ReactTestRenderer.act(() => {
        renderer = ReactTestRenderer.create(diaryList(onOpen, onEdit));
      });

      const row = renderer!.root.findByProps({
        accessibilityLabel: '今天的日记',
      });
      expect(
        renderer!.root.findByProps({ accessibilityViewIsModal: true }),
      ).toBeTruthy();
      expect(row.props.accessibilityHint).toContain('向左滑动');
      expect(row.props.accessibilityActions).toEqual([
        { name: 'edit', label: '编辑' },
      ]);

      await ReactTestRenderer.act(() => row.props.onPress());
      expect(onOpen).toHaveBeenCalledWith(diaryTarget);
      expect(onEdit).not.toHaveBeenCalled();
      await ReactTestRenderer.act(async () =>
        row.props.onAccessibilityAction({
          nativeEvent: { actionName: 'edit' },
        }),
      );
      await time(17);
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onEdit).toHaveBeenCalledTimes(1);
      expect(onEdit).toHaveBeenCalledWith(diaryTarget);

      expect(
        renderer!.root.findByProps({ children: '2026 年 8 月' }),
      ).toBeTruthy();
    } finally {
      await ReactTestRenderer.act(async () => renderer?.unmount());
      jest.useRealTimers();
    }
  });

  describe('station content row gestures', () => {
    let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
    let onOpen: jest.Mock;
    let onEdit: jest.Mock;

    async function mount(reduceMotion: boolean) {
      jest
        .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
        .mockResolvedValue(reduceMotion);
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(diaryList(onOpen, onEdit));
      });
      await time(17);
    }

    beforeEach(() => {
      jest.useFakeTimers({
        doNotFake: ['queueMicrotask', 'setImmediate', 'clearImmediate'],
      });
      onOpen = jest.fn();
      onEdit = jest.fn();
    });

    afterEach(async () => {
      await ReactTestRenderer.act(async () => renderer?.unmount());
      renderer = undefined;
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    it('requires a clear left swipe and keeps the original distance and flick thresholds', async () => {
      await mount(true);
      for (const [dx, dy] of [
        [-8, 0],
        [-20, 15],
        [30, 0],
      ] as const) {
        const row = contentGesture();
        await ReactTestRenderer.act(async () => {
          row.begin();
          row.move(dx, dy);
          row.cancel();
        });
        expect(row.activation).not.toHaveBeenCalled();
      }

      const release = async (dx: number, dy: number, vx: number) => {
        const row = contentGesture();
        await ReactTestRenderer.act(async () => {
          row.begin();
          row.move(-9, 0);
          row.move(-9 + dx, dy, vx);
          row.end();
        });
      };
      await release(-71, 0, -549);
      await release(-75, 60, -1000);
      expect(onEdit).not.toHaveBeenCalled();
      await release(-72, 0, 0);
      expect(onEdit).toHaveBeenCalledTimes(1);
      await time(17);
      await release(-30, 0, -550);
      expect(onEdit).toHaveBeenCalledTimes(2);
      expect(onEdit).toHaveBeenLastCalledWith(diaryTarget);
      expect(onOpen).not.toHaveBeenCalled();
      await time(17);
      expect(rowTransform(renderer!)).toEqual([{ translateX: 0 }]);
    });

    it('tracks the finger and edits only after its 180 ms exit animation', async () => {
      await mount(false);
      const row = contentGesture();
      await ReactTestRenderer.act(async () => {
        row.begin();
        row.move(-9, 0);
        row.move(-89, 0);
      });
      await time(17);
      expect(rowTransform(renderer!)).toEqual([{ translateX: -80 }]);
      expect(onEdit).not.toHaveBeenCalled();
      await ReactTestRenderer.act(async () => row.end());
      await time(160);
      expect(onEdit).not.toHaveBeenCalled();
      await time(60);
      expect(onEdit).toHaveBeenCalledTimes(1);
      expect(onEdit).toHaveBeenCalledWith(diaryTarget);
      expect(onOpen).not.toHaveBeenCalled();
      await time(17);
      expect(rowTransform(renderer!)).toEqual([{ translateX: 0 }]);
    });

    it('picks up an interrupted exit animation from its current position without editing', async () => {
      await mount(false);
      const firstSwipe = contentGesture();
      await ReactTestRenderer.act(async () => {
        firstSwipe.begin();
        firstSwipe.move(-9, 0);
        firstSwipe.move(-89, 0);
        firstSwipe.end();
      });
      await time(64);
      const transform = rowTransform(renderer!);
      const offset = (transform?.[0] as { translateX: number }).translateX;
      expect(offset).toBeLessThan(-80);
      expect(onEdit).not.toHaveBeenCalled();

      const interruption = contentGesture();
      await ReactTestRenderer.act(async () => {
        interruption.begin();
        interruption.move(-9, 0);
      });
      await time(17);
      expect(rowTransform(renderer!)).toEqual([{ translateX: offset }]);
      await ReactTestRenderer.act(async () => interruption.move(11, 0));
      await time(17);
      expect(rowTransform(renderer!)).toEqual([{ translateX: offset + 20 }]);
      await ReactTestRenderer.act(async () => interruption.cancel());
      await time(1000);
      expect(rowTransform(renderer!)).toEqual([{ translateX: 0 }]);
      expect(onEdit).not.toHaveBeenCalled();
      expect(onOpen).not.toHaveBeenCalled();
    });

    it('restores a cancelled row and ignores an exit animation that completes after unmount', async () => {
      await mount(false);
      const row = contentGesture();
      await ReactTestRenderer.act(async () => {
        row.begin();
        row.move(-9, 0);
        row.move(-105, 0);
        row.cancel();
      });
      await time(1000);
      expect(rowTransform(renderer!)).toEqual([{ translateX: 0 }]);
      expect(onEdit).not.toHaveBeenCalled();

      const newSwipe = contentGesture();
      await ReactTestRenderer.act(async () => {
        newSwipe.begin();
        newSwipe.move(-9, 0);
        newSwipe.move(-105, 0);
        newSwipe.end();
      });
      await time(64);
      expect(onEdit).not.toHaveBeenCalled();
      await ReactTestRenderer.act(async () => renderer?.unmount());
      renderer = undefined;
      await time(500);
      expect(onEdit).not.toHaveBeenCalled();
      expect(onOpen).not.toHaveBeenCalled();
    });
  });

  it('keeps the selected diary audience when the visibility menu is reopened and cancelled', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const onSubmit = jest.fn();
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    try {
      await ReactTestRenderer.act(() => {
        renderer = ReactTestRenderer.create(
          <StationCreateSheet
            fullScreen
            isSaving={false}
            kind="diary"
            language="zh"
            onBack={jest.fn()}
            onSubmit={onSubmit}
            palette={palettes.light}
          />,
        );
      });
      const row = renderer.root.findByType(StationVisibilityRow);
      const open = () =>
        row.findByProps({ accessibilityRole: 'button' }).props.onPress();
      expect(row.props.visibility).toBe('private');
      await ReactTestRenderer.act(open);
      const buttons = alert.mock.calls[0][2];
      expect(buttons?.map(button => button.text)).toEqual([
        '仅自己可见',
        '好友可见',
        '公开',
        '取消',
      ]);
      await ReactTestRenderer.act(() => buttons?.[1].onPress?.());
      await ReactTestRenderer.act(open);
      await ReactTestRenderer.act(() =>
        alert.mock.calls[1][2]?.[3].onPress?.(),
      );
      await ReactTestRenderer.act(() =>
        renderer.root.findByType(TextInput).props.onChangeText('日记'),
      );
      await ReactTestRenderer.act(() =>
        renderer.root
          .findByProps({ accessibilityLabel: '保存' })
          .props.onPress(),
      );
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ visibility: 'friends' }),
      );
    } finally {
      alert.mockRestore();
      await ReactTestRenderer.act(() => renderer?.unmount());
    }
  });

  it('requires at least one photo before a new album can be saved', async () => {
    const onSubmit = jest.fn();
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <StationCreateSheet
          fullScreen
          isSaving={false}
          kind="album"
          language="zh"
          onBack={jest.fn()}
          onSubmit={onSubmit}
          palette={palettes.light}
        />,
      );
    });

    const inputs = renderer!.root.findAllByType(TextInput);
    await ReactTestRenderer.act(() => inputs[0].props.onChangeText('旅行相册'));
    const save = renderer!.root.findByProps({ accessibilityLabel: '保存' });
    expect(save.props.disabled).toBe(true);

    await ReactTestRenderer.act(() => renderer!.unmount());
  });

  it('reuses one album save key across retries and gives a new form a new key for the same title', async () => {
    const select = jest
      .spyOn(stationMediaPicker, 'pickStationImagesFromLibrary')
      .mockResolvedValue([
        {
          kind: 'image',
          uri: 'file:///album-fixture.jpg',
          originalFilename: 'album-fixture.jpg',
          mimeType: 'image/jpeg',
          byteSize: 42,
          width: null,
          height: null,
        },
      ]);
    const onSubmit = jest.fn();
    let renderer: ReactTestRenderer.ReactTestRenderer;
    const mountForm = async () => {
      await ReactTestRenderer.act(() => {
        renderer = ReactTestRenderer.create(
          <StationCreateSheet
            fullScreen
            isSaving={false}
            kind="album"
            language="zh"
            onBack={jest.fn()}
            onSubmit={onSubmit}
            palette={palettes.light}
          />,
        );
      });
      await ReactTestRenderer.act(async () => {
        renderer.root
          .findAllByType(TextInput)[0]
          .props.onChangeText('旅行相册');
        await renderer.root
          .findByProps({ accessibilityLabel: '添加照片' })
          .props.onPress();
      });
    };

    try {
      await mountForm();
      const save = () =>
        renderer.root
          .findByProps({ accessibilityLabel: '保存' })
          .props.onPress();
      await ReactTestRenderer.act(save);
      await ReactTestRenderer.act(save);
      await ReactTestRenderer.act(() => renderer.unmount());
      await mountForm();
      await ReactTestRenderer.act(save);
      const [first, retry, fresh] = onSubmit.mock.calls.map(
        ([payload]) => payload,
      );
      expect(first.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
      expect(retry).toEqual(first);
      expect(fresh.title).toBe(first.title);
      expect(fresh.idempotencyKey).not.toBe(first.idempotencyKey);
    } finally {
      select.mockRestore();
      if (renderer!) await ReactTestRenderer.act(() => renderer.unmount());
    }
  });
});
