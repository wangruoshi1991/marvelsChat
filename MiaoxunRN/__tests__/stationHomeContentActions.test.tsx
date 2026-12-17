import React from 'react';
import { Alert, Image, ScrollView, Share, Text, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import TestRenderer, { act } from 'react-test-renderer';

import { AIAssistGestureSurface } from '../src/features/assist/AIAssistGestureSurface';
import { AIAssistAction } from '../src/features/assist/aiAssistTypes';
import { AgentGlyphAvatar } from '../src/features/messages/AgentGlyphAvatar';
import { SecondFloorAlbumList } from '../src/features/second-floor/SecondFloorAlbumList';
import { secondFloorTheme } from '../src/features/second-floor/secondFloorTheme';
import {
  emptyProfile,
  emptyStationContent,
} from '../src/features/session/sessionDefaults';
import {
  AgentList,
  moduleBindingForAgent,
} from '../src/features/station/StationAgentCards';
import { StationPostsPanel } from '../src/features/station/StationPostsPanel';
import {
  OwnedAgentDTO,
  StationAlbumDTO,
  StationDiaryEntryDTO,
  StationMediaAssetDTO,
  StationPostDTO,
} from '../src/models/api';
import { palettes } from '../src/shared/theme';

const mockAssist = {
  activeSourceId: undefined,
  dismiss: jest.fn(),
  askButler: jest.fn(),
  open: jest.fn(),
  move: jest.fn(),
  release: jest.fn(),
  getGeneration: () => 0,
  routeKey: 'station',
};
jest.mock('../src/features/assist/AIAssistProvider', () => ({
  useAIAssist: () => mockAssist,
}));

const entry = {
  id: 'diary-1',
  title: '日记标题',
  body: '真实日记正文',
} as StationDiaryEntryDTO;
const album = {
  id: 'album-1',
  title: '相册标题',
  description: '真实相册描述',
  mediaCount: 1,
} as StationAlbumDTO;
const post: StationPostDTO = {
  id: 'post-1',
  userId: 'user-1',
  body: '动态标题\n\n真实动态正文',
  locationLabel: '',
  visibility: 'private',
  agentCapabilities: [],
  likeCount: 0,
  favoriteCount: 0,
  commentCount: 0,
  likedByMe: false,
  favoritedByMe: false,
  media: [],
};

let renderer: TestRenderer.ReactTestRenderer;
beforeEach(() => jest.clearAllMocks());
afterEach(async () => {
  await act(() => renderer?.unmount());
  jest.restoreAllMocks();
});

async function renderTimeline() {
  const onOpenDiaryDetail = jest.fn();
  const onDeletePost = jest.fn();
  await act(async () => {
    renderer = TestRenderer.create(
      <StationPostsPanel
        language="zh"
        ownedAgents={[]}
        palette={palettes.light}
        profile={emptyProfile}
        renderUserAvatar={() => <Text>头像</Text>}
        stationContent={{
          ...emptyStationContent,
          diaryEntries: [entry],
          posts: [post],
        }}
        token="owner"
        onActionError={jest.fn()}
        onActionMessage={jest.fn()}
        onDeletePost={onDeletePost}
        onSetStationPostInteraction={jest.fn()}
        onOpenDiaryDetail={onOpenDiaryDetail}
      />,
    );
  });
  return { onOpenDiaryDetail, onDeletePost };
}

async function renderAlbums(mediaAssets: StationMediaAssetDTO[] = []) {
  const onOpen = jest.fn();
  const onEdit = jest.fn();
  const onCreate = jest.fn();
  await act(async () => {
    renderer = TestRenderer.create(
      <SecondFloorAlbumList
        albums={[album]}
        mediaAssets={mediaAssets}
        token="unit-token"
        language="zh"
        theme={secondFloorTheme('auth', 'light')}
        onOpen={onOpen}
        onEdit={onEdit}
        onCreate={onCreate}
      />,
    );
  });
  return { onOpen, onEdit, onCreate };
}

async function select(
  surface: TestRenderer.ReactTestInstance,
  direction: AIAssistAction['direction'],
) {
  const actions: AIAssistAction[] = surface.props.actions;
  const action = actions.find(item => item.direction === direction)!;
  await act(() => action.onSelect(surface.props.object));
}

test('opens the selected diary and shares only the selected post with the system and Butler', async () => {
  const share = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: Share.sharedAction });
  const { onOpenDiaryDetail } = await renderTimeline();
  const diary = renderer.root.findByProps({
    accessibilityLabel: '打开日记日记标题',
  });
  expect(diary.findByProps({ children: entry.body })).toBeTruthy();
  act(() => diary.props.onPress());
  expect(onOpenDiaryDetail).toHaveBeenCalledWith(entry.id);
  expect(share).not.toHaveBeenCalled();
  expect(mockAssist.askButler).not.toHaveBeenCalled();

  const surface = renderer.root.findByType(AIAssistGestureSurface);
  await select(surface, 'up');
  expect(share).toHaveBeenCalledWith({ message: post.body });
  await select(surface, 'right');
  expect(mockAssist.askButler).toHaveBeenCalledWith({
    kind: 'station-post',
    id: post.id,
    title: '这条动态',
    metadata: {
      content: post.body,
      visibility: post.visibility,
      mediaCount: 0,
    },
  });
});

test('copy uses the full post text and cancelling More never deletes the post', async () => {
  const alert = jest.spyOn(Alert, 'alert');
  const { onDeletePost } = await renderTimeline();
  const surface = renderer.root.findByType(AIAssistGestureSurface);
  await select(surface, 'down');
  expect(Clipboard.setString).toHaveBeenCalledWith(post.body);
  await select(surface, 'left');
  const buttons = alert.mock.calls[0][2]!;
  expect(buttons.map(button => button.text)).toEqual(['取消', '删除']);
  await act(() => buttons[0].onPress?.());
  expect(onDeletePost).not.toHaveBeenCalled();
});

test('shares only album text and never sends private media URLs or authorization to Butler', async () => {
  const share = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: Share.sharedAction });
  const alert = jest.spyOn(Alert, 'alert');
  const media = {
    id: 'private-media-1',
    albumId: album.id,
    kind: 'image',
    status: 'uploaded',
  } as StationMediaAssetDTO;
  await renderAlbums([media]);
  await act(async () => {
    renderer.root
      .findByType(ScrollView)
      .props.onLayout({ nativeEvent: { layout: { height: 300 } } });
    renderer.root
      .findByProps({ testID: 'second-floor-album-grid' })
      .props.onLayout({ nativeEvent: { layout: { y: 150 } } });
    renderer.root
      .find(
        node =>
          node.type === View &&
          node.props.testID === 'second-floor-album-album-1',
      )
      .props.onLayout({ nativeEvent: { layout: { y: 0, height: 140 } } });
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  });
  expect(
    renderer.root.findByType(Image).props.source.headers.Authorization,
  ).toBe('Bearer unit-token');
  const [cover] = renderer.root.findAllByType(AIAssistGestureSurface);
  await select(cover, 'left');
  const buttons = alert.mock.calls[0][2]!;
  expect(buttons.map(button => button.text)).toEqual([
    '分享文字',
    '复制文字',
    '取消',
  ]);
  await act(() => buttons[0].onPress?.());
  expect(share).toHaveBeenCalledWith({ message: '相册标题\n\n真实相册描述' });
  await select(cover, 'left');
  await act(() => alert.mock.calls[1][2]![1].onPress?.());
  expect(Clipboard.setString).toHaveBeenCalledWith('相册标题\n\n真实相册描述');
  await select(cover, 'right');
  expect(mockAssist.askButler).toHaveBeenCalledWith({
    kind: 'station-album',
    id: album.id,
    title: album.title,
    scene: {
      page: 'second-floor.albums',
      label: '讯 · 二楼 · 相册',
      module: { key: 'album-grid', label: '相册列表' },
    },
  });
  const transferred = JSON.stringify(mockAssist.askButler.mock.calls);
  expect(transferred).not.toContain('unit-token');
  expect(transferred).not.toContain(media.id);
  expect(transferred).not.toContain('/api/');
});

test('cover and caption offer the same independent open, Butler, edit and More actions', async () => {
  const alert = jest.spyOn(Alert, 'alert');
  const { onEdit, onOpen, onCreate } = await renderAlbums();
  const surfaces = renderer.root.findAllByType(AIAssistGestureSurface);
  expect(surfaces).toHaveLength(2);
  for (const surface of surfaces) {
    const actions: AIAssistAction[] = surface.props.actions;
    expect(
      actions.map(({ direction, label }) => ({ direction, label })),
    ).toEqual([
      { direction: 'up', label: '查看相册' },
      { direction: 'right', label: '妙管家' },
      { direction: 'down', label: '编辑相册' },
      { direction: 'left', label: '更多' },
    ]);
    await select(surface, 'down');
    expect(onEdit).toHaveBeenLastCalledWith(album.id);
    expect(mockAssist.askButler).not.toHaveBeenCalled();
    await select(surface, 'right');
    expect(mockAssist.askButler).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'station-album',
        id: album.id,
        scene: expect.objectContaining({ page: 'second-floor.albums' }),
      }),
    );
    expect(mockAssist.askButler.mock.calls.at(-1)![0]).not.toHaveProperty(
      'intent',
    );
    await select(surface, 'left');
    const cancel = alert.mock.calls
      .at(-1)![2]!
      .find(button => button.style === 'cancel')!;
    expect(cancel.text).toBe('取消');
    await act(() => cancel.onPress?.());
    expect(onOpen).not.toHaveBeenCalled();
    expect(Clipboard.setString).not.toHaveBeenCalled();
    await select(surface, 'up');
    expect(onOpen).toHaveBeenCalledWith(album.id);
    mockAssist.askButler.mockClear();
    onOpen.mockClear();
  }
  expect(onEdit).toHaveBeenCalledTimes(2);
  expect(onCreate).not.toHaveBeenCalled();
});

test.each(['分享文字', '复制文字'])(
  'an obsolete album menu blocks %s after leaving the page',
  async label => {
    const alert = jest.spyOn(Alert, 'alert');
    const share = jest.spyOn(Share, 'share');
    await renderAlbums();
    const [cover] = renderer.root.findAllByType(AIAssistGestureSurface);
    await select(cover, 'left');
    const button = alert.mock.calls[0][2]!.find(item => item.text === label)!;
    await act(() => renderer.unmount());
    await act(() => button.onPress?.());
    expect(share).not.toHaveBeenCalled();
    expect(Clipboard.setString).not.toHaveBeenCalled();
  },
);

const butler: OwnedAgentDTO = {
  id: 'miaoxun-butler',
  name: '妙讯管家',
  description: '管家',
  category: 'assistant',
  grantedScopes: [],
  enabled: true,
  identity: {
    avatarKind: 'agent-mark',
    mark: '妙',
    shape: 'circle',
    colors: { background: '#000000', foreground: '#FFFFFF', accent: '#abcdef' },
  },
};

async function renderAgents(agents: OwnedAgentDTO[]) {
  const open = jest.fn();
  await act(async () => {
    renderer = TestRenderer.create(
      <AgentList
        agents={agents}
        language="zh"
        palette={palettes.light}
        updatingAgentId={null}
        onOpenAgentThread={open}
        onRemoveAgent={jest.fn()}
      />,
    );
  });
  return open;
}

test('renders Butler through the shared glyph with its published identity', async () => {
  await renderAgents([butler]);
  const glyph = renderer.root.findByType(AgentGlyphAvatar);
  expect(glyph.props.agentId).toBe(butler.id);
  expect(glyph.props.identity).toBe(butler.identity);
});

test('opens the album conversation without a separate Find media shortcut', async () => {
  const albumManager = {
    ...butler,
    id: 'album-manager',
    name: '相册管理',
    description: '',
    identity: null,
  };
  const open = await renderAgents([albumManager]);
  act(() =>
    renderer.root
      .findByProps({ accessibilityLabel: '与 相册管理 对话' })
      .props.onPress(),
  );
  expect(open).toHaveBeenCalledWith('album-manager');
  expect(
    renderer.root.findAllByProps({ testID: 'station-home-find-media' }),
  ).toHaveLength(0);
  expect(moduleBindingForAgent('media-retrieval', 'zh')).toBe(
    '相册管理对话 / 检索协作能力',
  );
});
