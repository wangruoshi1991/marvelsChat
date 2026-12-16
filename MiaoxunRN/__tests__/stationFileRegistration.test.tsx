import React from 'react';
import { AppState, Text, TextInput } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { SecondFloorFiles } from '../src/features/second-floor/SecondFloorFiles';
import { secondFloorTheme } from '../src/features/second-floor/secondFloorTheme';
import { emptyStationContent } from '../src/features/session/sessionDefaults';
import { StationFileAssetDTO } from '../src/models/api';
import { WorkspaceButton } from '../src/shared/workspaceUi';

let renderer: TestRenderer.ReactTestRenderer;
const asset: StationFileAssetDTO = {
  id: 'registered-text',
  originalFilename: 'notes.md.txt',
  mimeType: 'text/plain',
  storageProvider: 'inline',
  sourceKind: 'inline_text',
  status: 'processed',
};
const inputs = () => renderer.root.findAllByType(TextInput);
const button = (label: string) =>
  renderer.root
    .findAllByType(WorkspaceButton)
    .find(node => node.props.label === label)!;
const text = () =>
  renderer.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat()
    .join(' ');

const files = (create: jest.Mock, fileAssets: StationFileAssetDTO[] = []) => (
  <SecondFloorFiles
    theme={secondFloorTheme('auth', 'light')}
    language="zh"
    session={
      {
        token: 'owner',
        stationContent: { ...emptyStationContent, fileAssets },
        createStationFileAsset: create,
        stationFileAsset: jest
          .fn()
          .mockResolvedValue({ ...fileAssets[0], content: null }),
      } as unknown as React.ComponentProps<typeof SecondFloorFiles>['session']
    }
  />
);

async function openEditor(create: jest.Mock) {
  await act(async () => {
    renderer = TestRenderer.create(files(create));
  });
  act(() => button('添加文字素材').props.onPress());
}

beforeEach(() => {
  AppState.currentState = 'active';
});

afterEach(() => {
  if (renderer) act(() => renderer.unmount());
});

test('registration starts blank and cannot submit prefilled demonstration content', async () => {
  const create = jest.fn();
  await openEditor(create);
  expect(inputs().map(node => node.props.value)).toEqual(['', '']);
  expect(button('保存素材').props.disabled).toBe(true);
  expect(inputs()[1].props.maxLength).toBe(1000);
  await act(async () => {
    await button('保存素材').props.onPress();
  });
  expect(create).not.toHaveBeenCalled();
});

test('registers literal text once, opens the saved file and clears the editor on success', async () => {
  let resolve!: (result: StationFileAssetDTO) => void;
  const pending = new Promise<StationFileAssetDTO>(done => {
    resolve = done;
  });
  const create = jest.fn().mockReturnValue(pending);
  await openEditor(create);
  const content = '  <script>source</script>\n\t原文  ';
  act(() => {
    inputs()[0].props.onChangeText(' notes.md ');
    inputs()[1].props.onChangeText(content);
  });
  const send = button('保存素材').props.onPress;
  let request!: Promise<void>;
  act(() => {
    request = send();
    send();
  });
  expect(create).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledWith({
    originalFilename: 'notes.md.txt',
    mimeType: 'text/plain',
    content,
    metadata: { source: 'second-floor-text' },
    idempotencyKey: expect.stringMatching(/\S+/),
  });
  await act(async () => {
    renderer.update(files(create, [asset]));
    resolve(asset);
    await request;
  });
  expect(text()).toContain(asset.originalFilename);
  act(() => button('返回文件列表').props.onPress());
  act(() => button('添加文字素材').props.onPress());
  expect(inputs().map(node => node.props.value)).toEqual(['', '']);
});

test('failed registration shows the error, retains the draft and retries with the same key', async () => {
  const create = jest.fn().mockRejectedValue(new Error('保存失败'));
  await openEditor(create);
  act(() => {
    inputs()[0].props.onChangeText('notes.txt');
    inputs()[1].props.onChangeText('  保留原文\n');
  });
  await act(async () => {
    await button('保存素材').props.onPress();
  });
  expect(text()).toContain('保存失败');
  expect(inputs().map(node => node.props.value)).toEqual([
    'notes.txt',
    '  保留原文\n',
  ]);
  expect(create.mock.calls[0][0].originalFilename).toBe('notes.txt');
  await act(async () => {
    await button('保存素材').props.onPress();
  });
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[1][0]).toEqual(create.mock.calls[0][0]);
});

test('existing file previews render as selectable plain text without heuristic summaries', async () => {
  const preview = '<p>保留标签</p>\n  保留空白';
  const oldAsset = {
    ...asset,
    originalFilename: 'notes.md',
    mimeType: 'text/markdown',
    preprocessingResult: {
      title: '旧猜测标题',
      summary: '旧规则摘要',
      tags: ['旧标签'],
      textPreview: preview,
    },
  };
  await act(async () => {
    renderer = TestRenderer.create(files(jest.fn(), [oldAsset]));
  });
  await act(async () => {
    await renderer.root
      .findByProps({ accessibilityLabel: '查看notes.md' })
      .props.onPress();
  });
  expect(text()).toContain('notes.md');
  expect(text()).toContain(preview);
  expect(text()).not.toContain('旧规则摘要');
  expect(text()).not.toContain('旧猜测标题');
  expect(text()).not.toContain('旧标签');
  expect(
    renderer.root
      .findAllByType(Text)
      .some(node => node.props.selectable && node.props.children === preview),
  ).toBe(true);
});
