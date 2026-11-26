import React from 'react';
import { Keyboard, Platform, StyleSheet, Text, TextInput } from 'react-native';
import type { KeyboardEvent, KeyboardEventName } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import {
  AIRequestComposer,
  type AIRequestComposerHandle,
} from '../src/features/ai/AIRequestComposer';
import { MiaoShortcutCard } from '../src/features/miao/MiaoShortcutCard';
import { persistentAssistReference } from '../src/features/ai/assistContext';
import {
  assistContextSummary,
  buildAssistMessage,
} from '../src/features/assist/assistRequest';
import { AIAssistObjectReference } from '../src/features/assist/aiAssistTypes';
import { WorkspaceButton } from '../src/shared/workspaceUi';
import { palettes } from '../src/shared/theme';
import { workspaceAssistContext } from '../src/features/assist/workspaceAssistContext';
import { agentWorkspace, workspaceStep } from '../__fixtures__/agentWorkspace';

test('a chat image carries its exact source message reference without adding content to the user question', () => {
  const image: AIAssistObjectReference = {
    kind: 'chat-image',
    id: '0b37d688-547e-4d21-9b20-3053732ef181',
    title: '聊天图片',
    metadata: { messageId: '26062fe6-dfea-4275-896e-68d86fa43ba0' },
  };
  expect(persistentAssistReference(image)).toEqual({
    kind: 'chat-image',
    id: image.id,
    title: image.title,
    messageId: image.metadata!.messageId,
  });
  expect(buildAssistMessage('图里有什么？', undefined, image, 'zh')).toBe(
    '图里有什么？',
  );
  expect(
    persistentAssistReference({ ...image, metadata: undefined }),
  ).toBeNull();
});

test('Android request footer moves above the keyboard while Back preserves the draft', () => {
  const originalOS = Platform.OS;
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    value: 'android',
  });
  const listeners = new Map<
    KeyboardEventName,
    (event: KeyboardEvent) => void
  >();
  const remove = jest.fn();
  const listen = jest
    .spyOn(Keyboard, 'addListener')
    .mockImplementation((event, callback) => {
      listeners.set(event, callback);
      return { remove } as unknown as ReturnType<typeof Keyboard.addListener>;
    });
  const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
  const ref = React.createRef<AIRequestComposerHandle>();
  const onClose = jest.fn();
  const onContinue = jest.fn();
  let renderer: TestRenderer.ReactTestRenderer | undefined;
  try {
    act(() => {
      renderer = TestRenderer.create(
        <AIRequestComposer
          ref={ref}
          palette={palettes.light}
          language="zh"
          draft="图里有什么？"
          onChangeDraft={jest.fn()}
          onClose={onClose}
          onContinue={onContinue}
        />,
      );
    });
    const frame = () =>
      renderer!.root.findByProps({ testID: 'ai-request-keyboard-frame' });
    frame().instance.measureInWindow.mockImplementation(
      (
        callback: (x: number, y: number, width: number, height: number) => void,
      ) => callback(0, 20, 360, 800),
    );
    const keyboardEvent: KeyboardEvent = {
      duration: 0,
      easing: 'keyboard',
      endCoordinates: { screenY: 560, screenX: 0, width: 360, height: 280 },
    };
    act(() => listeners.get('keyboardDidShow')?.(keyboardEvent));
    expect(StyleSheet.flatten(frame().props.style).paddingBottom).toBe(260);
    act(() => expect(ref.current?.dismissAndroidKeyboard()).toBe(true));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(renderer!.root.findByType(TextInput).props.value).toBe(
      '图里有什么？',
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(onContinue).not.toHaveBeenCalled();
    act(() => listeners.get('keyboardDidHide')?.(keyboardEvent));
    expect(
      StyleSheet.flatten(frame().props.style).paddingBottom,
    ).toBeUndefined();
    expect(ref.current?.dismissAndroidKeyboard()).toBe(false);
  } finally {
    act(() => renderer?.unmount());
    const registered = listen.mock.calls.length;
    const removed = remove.mock.calls.length;
    dismiss.mockRestore();
    listen.mockRestore();
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalOS,
    });
    expect(registered).toBeGreaterThanOrEqual(2);
    expect(removed).toBe(registered);
  }
});

test('workspace context includes only persisted participants and is independent from later mutations', () => {
  const workspace = agentWorkspace({
    steps: [
      workspaceStep(),
      workspaceStep({ id: 'node-2', key: 'coordinate-again' }),
      workspaceStep({
        id: 'node-3',
        key: 'retired-executor',
        agentId: 'retired-agent',
      }),
    ],
  });
  const agents = [
    {
      key: 'miaoxun-butler',
      name: '妙管家',
      version: '1',
      category: 'orchestrator',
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
      description: '',
      capabilities: [],
      permissions: [],
      status: 'registered',
    },
    {
      key: 'site-builder',
      name: '没有参与的建站助手',
      version: '1',
      category: 'station-builder',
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
      description: '',
      capabilities: [],
      permissions: [],
      status: 'registered',
    },
  ];
  const object = workspaceAssistContext(workspace, agents, 'zh');
  workspace.status = 'cancelled';
  workspace.revision += 1;
  workspace.steps[0].agentId = 'changed-later';
  agents[0].name = 'Changed later';
  expect(object.scene!.workspace!.participants).toEqual([
    { agentId: 'miaoxun-butler', name: '妙管家' },
    { agentId: 'retired-agent', name: 'retired-agent' },
  ]);
  expect(buildAssistMessage('分析', object.scene, object, 'zh')).toBe('分析');
  const content = assistContextSummary(object.scene, object, 'zh');
  expect(content).toContain('选中时协作中');
  expect(content).toContain('参与者：妙管家、其他参与者');
  expect(content).not.toMatch(
    /miaoxun-butler|retired-agent|记录版本|所在模块|发起位置/,
  );
  expect(content).not.toContain('没有参与的建站助手');
  expect(content).not.toContain('Changed later');
  expect(content).not.toContain('changed-later');
  expect(persistentAssistReference(object)).toBeNull();
});

test('Miao request composer uses the shared shortcut card and preserves the draft if Butler cannot open', async () => {
  const onClose = jest.fn();
  const onContinue = jest.fn(() => false);
  const onChangeDraft = jest.fn();
  const render = (draft: string) => (
    <SafeAreaInsetsContext.Provider
      value={{ top: 59, bottom: 34, left: 0, right: 0 }}
    >
      <AIRequestComposer
        palette={palettes.light}
        language="zh"
        presentation="miaoCard"
        draft={draft}
        scene={{ page: 'miao.feed', label: '妙' }}
        onChangeDraft={onChangeDraft}
        onClose={onClose}
        onContinue={onContinue}
      />
    </SafeAreaInsetsContext.Provider>
  );
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(render(''));
  });
  const text = () =>
    renderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat()
      .join(' ');
  expect(renderer.root.findByType(MiaoShortcutCard).props.testID).toBe(
    'miao-keyboard-card',
  );
  expect(text()).toContain('告诉我，你想做什么');
  expect(text()).toContain('写下你的想法，再交给 Agent 帮你安排。');
  const input = () => renderer.root.findByType(TextInput);
  const submit = () =>
    renderer.root
      .findAllByType(WorkspaceButton)
      .find(node => node.props.label === '理解并安排')!;
  expect(input().props.multiline).toBe(true);
  expect(input().props.autoFocus).toBe(true);
  expect(submit().props.disabled).toBe(true);

  const draft = '帮我安排周六吃饭';
  act(() => input().props.onChangeText(draft));
  expect(onChangeDraft).toHaveBeenCalledWith(draft);
  act(() => renderer.update(render(draft)));
  expect(submit().props.disabled).toBe(false);
  await act(async () => submit().props.onPress());
  expect(onContinue).toHaveBeenCalledWith(draft);
  expect(text()).toContain('草稿已保留');
  expect(input().props.value).toBe(draft);

  const close = renderer.root.findAllByProps({
    accessibilityLabel: '关闭需求面板',
  })[0];
  act(() => close.props.onPress());
  expect(onClose).toHaveBeenCalledTimes(1);
  act(() => renderer.unmount());
});

test('a workspace keeps its full display summary without copying that snapshot into the discussion body', () => {
  const goal = '旅'.repeat(1990);
  const object = workspaceAssistContext(agentWorkspace({ goal }), [], 'zh');
  const message = buildAssistMessage(
    '分析这个协作任务',
    object.scene,
    object,
    'zh',
  );
  const onContinue = jest.fn(() => true);
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <AIRequestComposer
        palette={palettes.light}
        language="zh"
        draft="分析这个协作任务"
        context={object}
        scene={object.scene}
        onChangeDraft={jest.fn()}
        onClose={jest.fn()}
        onContinue={onContinue}
      />,
    );
  });
  expect(message).toBe('分析这个协作任务');
  expect(
    renderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat()
      .join(' '),
  ).toContain(goal);
  expect(assistContextSummary(object.scene, object, 'zh')).toContain(
    '参与者：',
  );
  expect(
    renderer.root
      .findAllByType(WorkspaceButton)
      .find(node => node.props.label === '交给妙管家')!.props.disabled,
  ).toBe(false);
  expect(onContinue).not.toHaveBeenCalled();
  act(() => renderer.unmount());
});

test('task cards reference only the actual input message, never an unsupported task reference', () => {
  const object: AIAssistObjectReference = {
    kind: 'ai-task',
    id: 'task-1',
    title: '找照片',
    scene: {
      page: 'miao.feed',
      label: '妙',
      task: {
        id: 'task-1',
        goal: '找照片',
        status: 'running',
        phase: 'searching',
        agentId: 'album-manager',
        revision: 2,
        inputMessageId: 'message-1',
      },
    },
  };
  expect(persistentAssistReference(object)).toEqual({
    kind: 'chat-message',
    id: 'message-1',
    title: '找照片',
  });
  object.scene!.task!.inputMessageId = null;
  expect(persistentAssistReference(object)).toBeNull();
  object.scene!.task!.inputMessageId = 'local-unsent';
  expect(persistentAssistReference(object)).toBeNull();
});

test('restarted goals retain oversized followups for editing and cannot be sent until shortened', async () => {
  const draft =
    '原始目标'.repeat(400) + '\n已补充要求\n' + '补充说明'.repeat(200);
  const onContinue = jest.fn(() => true);
  let renderer!: TestRenderer.ReactTestRenderer;
  const render = (value: string) => (
    <AIRequestComposer
      palette={palettes.light}
      language="zh"
      draft={value}
      scene={{ page: 'miao.workspace', label: '妙 · 协作详情' }}
      onChangeDraft={jest.fn()}
      onClose={jest.fn()}
      onContinue={onContinue}
    />
  );
  act(() => {
    renderer = TestRenderer.create(render(draft));
  });
  const input = () => renderer.root.findByType(TextInput);
  const submit = () =>
    renderer.root
      .findAllByType(WorkspaceButton)
      .find(node => node.props.label === '交给妙管家')!;
  expect(input().props.value).toBe(draft);
  expect(input().props.maxLength).toBeUndefined();
  expect(input().props.editable).toBe(true);
  expect(submit().props.disabled).toBe(true);
  expect(onContinue).not.toHaveBeenCalled();
  act(() => renderer.update(render('保留全部要点后的精简目标')));
  expect(submit().props.disabled).toBe(false);
  await act(async () => submit().props.onPress());
  expect(onContinue).toHaveBeenCalledWith(
    expect.stringContaining('保留全部要点后的精简目标'),
  );
  act(() => renderer.unmount());
});

test('request length includes all selected context and never silently truncates it', () => {
  const object: AIAssistObjectReference = {
    kind: 'chat-draft',
    id: 'thread',
    title: '草稿',
    metadata: { content: '长'.repeat(1990) },
    scene: { page: 'messages.chat', label: '讯 · 对话' },
  };
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <AIRequestComposer
        palette={palettes.light}
        language="zh"
        draft="整理这段内容"
        context={object}
        scene={object.scene}
        onChangeDraft={jest.fn()}
        onClose={jest.fn()}
        onContinue={jest.fn(() => true)}
      />,
    );
  });
  const button = renderer.root
    .findAllByType(WorkspaceButton)
    .find(node => node.props.label === '交给妙管家')!;
  expect(button.props.disabled).toBe(true);
  expect(
    renderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .join(''),
  ).toContain('请精简或移除选中内容');
  expect(buildAssistMessage('整理', object.scene, object, 'zh')).toContain(
    '长'.repeat(1990),
  );
  act(() => renderer.unmount());
});

test('authenticated references do not use local metadata as the resource body', () => {
  const object: AIAssistObjectReference = {
    kind: 'station-album',
    id: 'album-1',
    title: '旅行',
    metadata: { content: 'Forged resource body' },
    scene: { page: 'second-floor.albums', label: '相册' },
  };
  const content = buildAssistMessage('分析', object.scene, object, 'zh');
  expect(content).toBe('分析');
  expect(persistentAssistReference(object)?.title).toBe('旅行');
  expect(content).not.toContain('Forged resource body');
});

test('long display titles fit the API without truncating the visible goal or splitting emoji', () => {
  const title = '旅'.repeat(158) + '🌊'.repeat(20);
  const object: AIAssistObjectReference = {
    kind: 'station-album',
    id: 'album-1',
    title,
    scene: { page: 'second-floor.albums', label: '相册' },
  };
  const reference = persistentAssistReference(object)!;
  expect(reference.title!.length).toBeLessThanOrEqual(160);
  expect(reference.title).toBe('旅'.repeat(158) + '…');
  expect(buildAssistMessage('整理', object.scene, object, 'zh')).toBe('整理');
  const task: AIAssistObjectReference = {
    ...object,
    kind: 'ai-task',
    scene: {
      page: 'miao.feed',
      label: '妙',
      task: {
        id: 'task-1',
        goal: title,
        status: 'queued',
        phase: 'queued',
        agentId: 'album-manager',
        revision: 1,
        inputMessageId: 'message-1',
      },
    },
  };
  expect(persistentAssistReference(task)?.title).toBe(reference.title);
});
