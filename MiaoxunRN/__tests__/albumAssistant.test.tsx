import React from 'react';
import {
  AccessibilityInfo,
  Alert,
  AppState,
  BackHandler,
  Platform,
  Text,
} from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { StationPhotoPreviewHost } from '../__fixtures__/stationPhotoPreviewHost';
import {
  albumAssistantConsent,
  albumAssistantConsentRequirement,
  albumAssistantDisclosure,
} from '../src/features/station/albumAssistantAuthorization';
import { StationPhotoViewer } from '../src/features/station/StationPhotoViewer';
import { ChatAttachmentViewer } from '../src/features/messages/ChatAttachmentViewer';
import { AlbumAssistantResults } from '../src/features/messages/AlbumAssistantResults';
import { ChatPageVisibility } from '../src/features/messages/ChatPageSurface';
import { StationMediaPreviewScreen } from '../src/features/station/StationMediaPreviewScreen';
import { AlbumAssistantStatus } from '../src/features/messages/AlbumAssistantStatus';
import { Action } from '../src/features/messages/ContentPreviewMessageCard';
import { RetrievalResultCard } from '../src/features/media-retrieval/RetrievalResultCard';
import { mediaRetrievalApi } from '../src/services/api/mediaRetrievalApi';
import { request } from '../src/services/api/http';
import { stationContentApi } from '../src/services/api/stationContentApi';
import { profileApi } from '../src/services/api/profileApi';
import { palettes } from '../src/shared/theme';
import {
  OverlayContent,
  OverlayHost,
  OverlayProvider,
} from '../src/shared/overlay/OverlayHost';

jest.mock('../src/services/api/mediaRetrievalApi', () => ({
  mediaRetrievalApi: { status: jest.fn() },
}));
jest.mock('../src/services/api/http', () => ({
  ...jest.requireActual('../src/services/api/http'),
  request: jest.fn(),
}));
jest.mock('../src/services/api/stationContentApi', () => ({
  stationContentApi: { stationMediaAsset: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () => {
  const NativeView = require('react-native').View;
  return {
    SafeAreaProvider: NativeView,
    SafeAreaView: NativeView,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});
const ready = {
  enabled: true,
  consentVersion: 'media-retrieval-consent-v1',
  availability: { canStartRun: true },
  backfill: { indexedAssets: 2, skippedAssets: 0, totalAssets: 2 },
};
const hit = {
  mediaAssetId: 'asset-1',
  kind: 'video',
  matchedFrameTimestampMs: 4000,
  summary: '公开视频',
  matchReasons: [],
  scoreBucket: 'high',
};
function withOverlay(children: React.ReactNode) {
  return (
    <OverlayProvider>
      <OverlayContent>{children}</OverlayContent>
      <OverlayHost />
    </OverlayProvider>
  );
}

beforeEach(() => {
  jest.resetAllMocks();
  jest
    .spyOn(AppState, 'addEventListener')
    .mockReturnValue({ remove: jest.fn() });
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(false);
  jest
    .spyOn(AccessibilityInfo, 'addEventListener')
    .mockImplementation(jest.fn().mockReturnValue({ remove: jest.fn() }));
});
afterEach(() => {
  jest.restoreAllMocks();
});

test('using an owned result photo is separate from opening the viewer and checks that it is still available', async () => {
  const image = {
    ...hit,
    kind: 'image',
    matchedFrameTimestampMs: null,
    summary: '海边',
    mediaAssetId: 'photo-1',
  };
  jest.mocked(request).mockResolvedValue([image, hit]);
  jest
    .mocked(stationContentApi.stationMediaAsset)
    .mockResolvedValueOnce({ id: 'other', kind: 'image', status: 'uploaded' })
    .mockResolvedValueOnce({
      id: image.mediaAssetId,
      kind: 'image',
      status: 'uploaded',
    });
  const onSelectPhoto = jest.fn();
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <AlbumAssistantResults
        token="owner"
        threadId="thread"
        messageId="reply"
        palette={palettes.light}
        language="zh"
        onSelectPhoto={onSelectPhoto}
      />,
    );
  });
  const use = () =>
    renderer.root
      .findAllByType(Action)
      .find(node => node.props.testID === 'album-use-result-photo-1')!;
  expect(renderer.root.findAllByType(RetrievalResultCard)).toHaveLength(2);
  expect(renderer.root.findAllByType(Action)).toHaveLength(1);
  await act(async () => use().props.onPress());
  expect(onSelectPhoto).not.toHaveBeenCalled();
  expect(JSON.stringify(renderer.toJSON())).toContain('照片已不可用');
  await act(async () => use().props.onPress());
  expect(onSelectPhoto).toHaveBeenCalledWith({
    kind: 'station-photo',
    id: 'photo-1',
    title: '海边',
  });
  expect(renderer.root.findAllByType(StationPhotoViewer)).toHaveLength(0);
  await act(async () => renderer.unmount());
});

test('an existing cloud consent is reused without another confirmation', async () => {
  jest.mocked(mediaRetrievalApi.status).mockResolvedValue(ready as never);
  const alert = jest.spyOn(Alert, 'alert');
  expect(
    await albumAssistantConsent('owner-token', 'zh', () => true),
  ).toBeUndefined();
  expect(alert).not.toHaveBeenCalled();
});

test('first use returns a requirement without prompting or writing', async () => {
  jest
    .mocked(mediaRetrievalApi.status)
    .mockResolvedValue({ ...ready, enabled: false } as never);
  const alert = jest.spyOn(Alert, 'alert');
  await expect(
    albumAssistantConsentRequirement('owner-token', 'zh', () => true),
  ).resolves.toBe('media-retrieval-consent-v1');
  expect(alert).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

test('cloud analysis disclosure includes all uploaded media, independent phone permission, and revocation', () => {
  const disclosure = albumAssistantDisclosure('zh');
  expect(disclosure).toContain('云端 AI 分析');
  expect(disclosure).toContain('当前账号下的全部已上传素材');
  expect(disclosure).toContain('手机相册访问权限独立');
  expect(disclosure).toContain('撤回授权并清理索引，原素材保留');
});

test.each([false, true])(
  'a late consent status for a changed account does not prompt or write, enabled=%s',
  async enabled => {
    let current = true;
    let complete!: (value: never) => void;
    jest.mocked(mediaRetrievalApi.status).mockImplementationOnce(
      () =>
        new Promise(resolve => {
          complete = resolve;
        }),
    );
    const alert = jest.spyOn(Alert, 'alert');
    const operation = albumAssistantConsent(
      'old-owner-token',
      'zh',
      () => current,
    ).then(consent =>
      profileApi.setAgentEnabled(
        'old-owner-token',
        'album-manager',
        true,
        consent,
      ),
    );
    current = false;
    complete({ ...ready, enabled } as never);
    await expect(operation).rejects.toThrow('账号已切换或操作已取消');
    expect(alert).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  },
);

test('missing consent rejects without a second prompt or API write', async () => {
  jest
    .mocked(mediaRetrievalApi.status)
    .mockResolvedValue({ ...ready, enabled: false } as never);
  const alert = jest.spyOn(Alert, 'alert');
  await expect(
    albumAssistantConsent('owner-token', 'zh', () => true),
  ).rejects.toThrow('重新查看范围及云端使用说明');
  expect(alert).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

test('explicit consent from the shared confirmation returns the version without another prompt', async () => {
  jest
    .mocked(mediaRetrievalApi.status)
    .mockResolvedValue({ ...ready, enabled: false } as never);
  const alert = jest.spyOn(Alert, 'alert');
  await expect(
    albumAssistantConsent(
      'owner-token',
      'zh',
      () => true,
      'media-retrieval-consent-v1',
    ),
  ).resolves.toBe('media-retrieval-consent-v1');
  expect(alert).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

test('a consent status failure propagates without prompting or performing an API write', async () => {
  jest
    .mocked(mediaRetrievalApi.status)
    .mockRejectedValue(new Error('无法读取授权状态'));
  const alert = jest.spyOn(Alert, 'alert');
  await expect(
    albumAssistantConsent('owner-token', 'zh', () => true),
  ).rejects.toThrow('无法读取授权状态');
  expect(alert).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

test('zero ready assets do not claim a partially searchable index', async () => {
  jest.mocked(mediaRetrievalApi.status).mockResolvedValue({
    ...ready,
    backfill: { indexedAssets: 0, skippedAssets: 0, totalAssets: 2 },
  } as never);
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <AlbumAssistantStatus
        token="owner"
        palette={palettes.light}
        language="zh"
        onAuthorize={jest.fn()}
        onError={jest.fn()}
      />,
    );
  });
  expect(renderer.root.findByType(Text).props.children).toContain('还没有完成');
  await act(async () => renderer.unmount());
});

test.each([
  [0, 2, 2, '没有可检索素材，也没有排队任务', false],
  [1, 2, 3, '可以查找已完成索引的素材', false],
  [0, 1, 2, '请等待处理完成', true],
  [1, 1, 3, '素材正在建立索引', true],
])(
  'unavailable media remain explicit with %i ready, %i unavailable and %i total',
  async (indexedAssets, skippedAssets, totalAssets, expected, pending) => {
    jest.mocked(mediaRetrievalApi.status).mockResolvedValue({
      ...ready,
      backfill: { indexedAssets, skippedAssets, totalAssets },
    } as never);
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <AlbumAssistantStatus
          token="owner"
          palette={palettes.light}
          language="zh"
          onAuthorize={jest.fn()}
          onError={jest.fn()}
        />,
      );
    });
    const displayed = renderer.root
      .findAllByType(Text)
      .map(node => String(node.props.children))
      .join(' ');
    expect(displayed).toContain(expected);
    expect(displayed).toContain(`${skippedAssets} 个素材需要检查处理状态`);
    expect(displayed).toContain('不会自动重试');
    expect(/请等待|正在建立索引/.test(displayed)).toBe(pending);
    await act(async () => renderer.unmount());
  },
);

test('polling replaces the waiting message once all indexing work is terminal', async () => {
  jest.useFakeTimers();
  jest
    .mocked(mediaRetrievalApi.status)
    .mockResolvedValueOnce({
      ...ready,
      backfill: { indexedAssets: 0, skippedAssets: 0, totalAssets: 1 },
    } as never)
    .mockResolvedValueOnce({
      ...ready,
      backfill: { indexedAssets: 0, skippedAssets: 1, totalAssets: 1 },
    } as never);
  let renderer!: TestRenderer.ReactTestRenderer;
  try {
    await act(async () => {
      renderer = TestRenderer.create(
        <AlbumAssistantStatus
          token="owner"
          palette={palettes.light}
          language="en"
          onAuthorize={jest.fn()}
          onError={jest.fn()}
        />,
      );
    });
    expect(renderer.root.findByType(Text).props.children).toContain(
      'Wait for processing',
    );
    await act(async () => jest.advanceTimersByTime(10000));
    const displayed = renderer.root
      .findAllByType(Text)
      .map(node => String(node.props.children))
      .join(' ');
    expect(displayed).toContain('no tasks are pending');
    expect(displayed).toContain('will not retry automatically');
    expect(displayed).not.toContain('Wait for processing');
  } finally {
    await act(async () => renderer?.unmount());
    jest.useRealTimers();
  }
});

test('a video found by tag displays a match reason without a frame time', async () => {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <RetrievalResultCard
        result={{
          ...hit,
          kind: 'video',
          scoreBucket: 'low',
          summary: '',
          matchedFrameTimestampMs: null,
          matchReasons: ['metadata-tag'],
        }}
        token="owner"
        palette={palettes.light}
        language="zh"
        disabled={false}
        onPress={jest.fn()}
      />,
    );
  });
  const displayed = renderer.root
    .findAllByType(Text)
    .map(node => String(node.props.children));
  expect(displayed).toContain('视频');
  expect(displayed).toContain('标签匹配');
  expect(displayed.join(' ')).not.toContain('0:00');
  await act(async () => renderer.unmount());
});

test('message references load owned results; changing accounts clears them and ignores stale previews', async () => {
  jest.mocked(request).mockResolvedValueOnce([hit]).mockResolvedValueOnce([]);
  let complete!: (value: never) => void;
  jest.mocked(stationContentApi.stationMediaAsset).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        complete = resolve;
      }),
  );
  let renderer!: TestRenderer.ReactTestRenderer;
  const render = (token: string) => (
    <AlbumAssistantResults
      token={token}
      threadId="thread"
      messageId="message"
      palette={palettes.light}
      language="zh"
    />
  );
  await act(async () => {
    renderer = TestRenderer.create(render('owner'));
  });
  expect(request).toHaveBeenCalledWith(
    '/api/threads/thread/messages/message/media-results',
    { token: 'owner' },
  );
  await act(async () =>
    renderer.root.findByType(RetrievalResultCard).props.onPress(),
  );
  await act(async () => renderer.update(render('other-owner')));
  await act(async () =>
    complete({ kind: 'video', status: 'uploaded' } as never),
  );
  expect(renderer.root.findAllByType(RetrievalResultCard)).toHaveLength(0);
  expect(
    renderer.root
      .findAllByType(Text)
      .some(node => String(node.props.children).includes('已不可用')),
  ).toBe(true);
  await act(async () => renderer.unmount());
});

test('malformed result references display a failure and can be retried', async () => {
  jest
    .mocked(request)
    .mockResolvedValueOnce([{ ...hit, mediaAssetId: undefined }])
    .mockResolvedValueOnce([hit]);
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <AlbumAssistantResults
        token="owner"
        threadId="thread"
        messageId="message"
        palette={palettes.light}
        language="zh"
      />,
    );
  });
  expect(renderer.root.findAllByType(RetrievalResultCard)).toHaveLength(0);
  expect(renderer.toJSON()).toMatchObject({
    children: [{ props: { accessibilityRole: 'button' } }],
  });
  await act(async () =>
    renderer.root.findByProps({ accessibilityRole: 'button' }).props.onPress(),
  );
  expect(renderer.root.findAllByType(RetrievalResultCard)).toHaveLength(1);
  await act(async () => renderer.unmount());
});

test.each(['resolve', 'reject'])(
  'an earlier selection cannot replace or reopen the latest preview (%s)',
  async completion => {
    const nextHit = { ...hit, mediaAssetId: 'asset-2' };
    jest.mocked(request).mockResolvedValue([hit, nextHit]);
    let finishFirst!: () => void;
    jest
      .mocked(stationContentApi.stationMediaAsset)
      .mockImplementationOnce(
        () =>
          new Promise((resolve, reject) => {
            finishFirst = () => {
              if (completion === 'reject')
                reject(new Error('Old preview failed'));
              else
                resolve({
                  id: hit.mediaAssetId,
                  kind: 'video',
                  status: 'uploaded',
                });
            };
          }),
      )
      .mockResolvedValueOnce({
        id: nextHit.mediaAssetId,
        kind: 'video',
        status: 'uploaded',
      });
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        withOverlay(
          <AlbumAssistantResults
            token="owner"
            threadId="thread"
            messageId="message"
            palette={palettes.light}
            language="en"
          />,
        ),
      );
    });
    const [first, second] = renderer.root.findAllByType(RetrievalResultCard);
    await act(async () => first.props.onPress());
    await act(async () => second.props.onPress());
    const player = renderer.root.findByType(StationMediaPreviewScreen);
    expect(player.props.asset.id).toBe(nextHit.mediaAssetId);
    await act(async () => player.props.onBack());
    await act(async () => finishFirst());
    expect(renderer.root.findAllByType(StationMediaPreviewScreen)).toHaveLength(
      0,
    );
    expect(JSON.stringify(renderer.toJSON())).not.toContain(
      'Old preview failed',
    );
    await act(async () => renderer.unmount());
  },
);

test('video results seek to the authenticated match and Android Back restores the result focus', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const back = jest
    .spyOn(BackHandler, 'addEventListener')
    .mockReturnValue({ remove: jest.fn() });
  const focus = jest
    .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
    .mockImplementation(() => undefined);
  jest.mocked(request).mockResolvedValue([hit]);
  jest.mocked(stationContentApi.stationMediaAsset).mockResolvedValue({
    id: hit.mediaAssetId,
    kind: 'video',
    status: 'uploaded',
  });
  const report = jest.fn();
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      withOverlay(
        <ChatPageVisibility.Provider value={report}>
          <AlbumAssistantResults
            token="owner"
            threadId="thread"
            messageId="message"
            palette={palettes.light}
            language="zh"
          />
        </ChatPageVisibility.Provider>,
      ),
    );
  });
  const label = `打开视频：${hit.summary}`;
  const open = () =>
    renderer.root
      .findAllByProps({ accessibilityLabel: label })
      .find(node => typeof node.props.onPress === 'function')!
      .props.onPress();
  await act(async () => open());
  const player = renderer.root.findByProps({ testID: 'native-video' });
  expect(player.props.source).toMatchObject({
    uri: expect.stringContaining('/api/station/media-assets/asset-1/file'),
    headers: { Authorization: 'Bearer owner' },
  });
  await act(async () => player.props.onLoad({ duration: 10 }));
  expect(player.props.seek).toHaveBeenCalledWith(4);
  expect(report.mock.calls).toEqual([[1]]);
  expect(focus).toHaveBeenLastCalledWith(
    expect.objectContaining({
      props: expect.objectContaining({ children: '素材预览' }),
    }),
    'focus',
  );
  const previous = renderer.root.findByType(StationMediaPreviewScreen).props;
  await act(async () => {
    expect(
      back.mock.lastCall?.[1]({ type: 'hardwareBackPress', timeStamp: 0 }),
    ).toBe(true);
  });
  await act(async () => {
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  });
  expect(focus).toHaveBeenLastCalledWith(
    expect.objectContaining({
      props: expect.objectContaining({ accessibilityLabel: label }),
    }),
    'focus',
  );
  expect(report.mock.calls).toEqual([[1], [-1]]);
  await act(async () => open());
  await act(async () => {
    previous.onBack();
    previous.onUnavailable(hit.mediaAssetId);
  });
  expect(renderer.root.findByType(StationMediaPreviewScreen)).toBeDefined();
  expect(renderer.root.findByType(RetrievalResultCard)).toBeDefined();
  await act(async () => renderer.unmount());
  expect(report.mock.calls).toEqual([[1], [-1], [1], [-1]]);
});

test('leaving chat invalidates a pending video preview without reloading the results', async () => {
  jest.mocked(request).mockResolvedValue([hit]);
  let complete!: (asset: {
    id: string;
    kind: 'video';
    status: 'uploaded';
  }) => void;
  jest.mocked(stationContentApi.stationMediaAsset).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        complete = resolve;
      }),
  );
  const render = (previewActive: boolean) =>
    withOverlay(
      <AlbumAssistantResults
        token="owner"
        threadId="thread"
        messageId="message"
        previewActive={previewActive}
        palette={palettes.light}
        language="zh"
      />,
    );
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(render(true));
  });
  const open = renderer.root.findByType(RetrievalResultCard).props.onPress;
  await act(async () => open());
  await act(async () => renderer.update(render(false)));
  await act(async () => renderer.update(render(true)));
  await act(async () => {
    complete({ id: hit.mediaAssetId, kind: 'video', status: 'uploaded' });
    open();
  });
  expect(request).toHaveBeenCalledTimes(1);
  expect(stationContentApi.stationMediaAsset).toHaveBeenCalledTimes(1);
  expect(renderer.root.findAllByType(StationMediaPreviewScreen)).toHaveLength(
    0,
  );
  await act(async () => renderer.unmount());
});

test('inline photo opens the tapped result in the authenticated swipeable gallery', async () => {
  const photo = (id: string) => ({
    ...hit,
    mediaAssetId: id,
    kind: 'image',
    matchedFrameTimestampMs: null,
    summary: id,
  });
  jest.mocked(request).mockResolvedValue([photo('first'), hit, photo('last')]);
  jest.mocked(stationContentApi.stationMediaAsset).mockResolvedValue({
    id: 'last',
    kind: 'image',
    status: 'uploaded',
  } as never);
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <StationPhotoPreviewHost>
        <AlbumAssistantResults
          token="owner"
          threadId="thread"
          messageId="message"
          palette={palettes.light}
          language="zh"
        />
      </StationPhotoPreviewHost>,
    );
  });
  const last = renderer.root.findAllByType(RetrievalResultCard)[2];
  expect(last.props.inline).toBe(true);
  await act(async () => last.props.onPress());
  expect(stationContentApi.stationMediaAsset).toHaveBeenCalledWith(
    'owner',
    'last',
  );
  expect(renderer.root.findByType(StationPhotoViewer).props.initialId).toBe(
    'last',
  );
  const viewer = () => renderer.root.findByType(ChatAttachmentViewer);
  expect(viewer().props.index).toBe(1);
  expect(
    viewer().props.images.map((image: { id: string }) => image.id),
  ).toEqual(['first', 'last']);
  expect(viewer().props.sourceFor(viewer().props.images[0])).toMatchObject({
    uri: expect.stringContaining('/api/station/media-assets/first/file'),
    headers: { Authorization: 'Bearer owner' },
  });
  await act(async () => viewer().props.onSelect(0));
  expect(viewer().props.index).toBe(0);
  await act(async () => viewer().props.onClose());
  expect(renderer.root.findAllByType(StationPhotoViewer)).toHaveLength(0);
  await act(async () => renderer.unmount());
});
