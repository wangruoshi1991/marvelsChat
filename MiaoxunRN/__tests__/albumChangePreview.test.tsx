import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { AlbumChangeMessageCard } from '../src/features/messages/AlbumChangeMessageCard';
import { Action } from '../src/features/messages/ContentPreviewMessageCard';
import {
  albumChangePreviewReference,
  albumChangeReferenceTitle,
  parseAlbumChangePreview,
  PendingAlbumChange,
} from '../src/models/albumChangePreview';
import { albumChangeApi } from '../src/services/api/albumChangeApi';
import { stationContentApi } from '../src/services/api/stationContentApi';
import { MiaoxunApiError, request } from '../src/services/api/http';
import {
  clearAIContractSession,
  setAIContractSession,
} from '../src/services/aiContract';
import { palettes } from '../src/shared/theme';

jest.mock('../src/services/api/http', () => ({
  ...jest.requireActual('../src/services/api/http'),
  request: jest.fn(),
}));
const api = jest.mocked(request);
const token = 'owner';
const pending: PendingAlbumChange = {
  version: 1,
  kind: 'rename',
  id: '10000000-0000-4000-8000-000000000001',
  revision: 1,
  snapshotHash: 'a'.repeat(64),
  threadId: '10000000-0000-4000-8000-000000000002',
  outputMessageId: '10000000-0000-4000-8000-000000000003',
  status: 'pending',
  snapshot: {
    albumId: '10000000-0000-4000-8000-000000000004',
    oldTitle: '旧册',
    newTitle: '新册',
    visibility: 'private',
  },
  allowedActions: ['confirm', 'reject'],
  result: null,
  expiresAt: '2027-01-01T00:00:00Z',
};
const confirmed = {
  ...pending,
  revision: 2,
  status: 'confirmed',
  snapshot: null,
  allowedActions: [],
  result: { albumId: pending.snapshot.albumId },
};
const rejected = {
  ...confirmed,
  status: 'rejected',
  result: null,
};
const photoId = '10000000-0000-4000-8000-000000000005';
const movePhoto = {
  ...pending,
  kind: 'move_photo',
  snapshot: {
    mediaId: photoId,
    filename: 'rome.jpg',
    sourceAlbum: null,
    targetAlbum: {
      id: pending.snapshot.albumId,
      title: '旅途',
      visibility: 'private',
    },
  },
} as const;
const appendTags = {
  ...pending,
  kind: 'append_tags',
  snapshot: {
    mediaId: photoId,
    filename: 'rome.jpg',
    existingTags: ['旧标签'],
    addedTags: ['相册'],
    finalTags: ['旧标签', '相册'],
  },
};
const defaultProps = {
  token,
  threadId: pending.threadId,
  messageId: pending.outputMessageId,
  previewId: pending.id,
  active: true,
  blocked: false,
  palette: palettes.light,
  language: 'zh' as const,
};
let renderer: ReactTestRenderer | undefined;
const action = (id: string) =>
  renderer!.root.findAllByType(Action).find(node => node.props.testID === id);
const confirm = () => action('album-rename-confirm');
const reject = () => action('album-rename-reject');
const refresh = () => action('album-rename-refresh');
const mount = async (overrides = {}) => {
  await act(async () => {
    renderer = create(
      <AlbumChangeMessageCard {...defaultProps} {...overrides} />,
    );
  });
};

beforeEach(() => {
  api.mockReset();
  setAIContractSession(token, { albumChanges: 1 });
});
afterEach(async () => {
  if (renderer) await act(async () => renderer?.unmount());
  renderer = undefined;
  clearAIContractSession();
});

test('preview references are limited to live agent messages and DTOs reject inconsistent actions', () => {
  const message = {
    senderType: 'agent',
    threadId: pending.threadId,
    metadata: { albumChangePreview: { id: pending.id, version: 1 as const } },
  };
  expect(albumChangePreviewReference(message, pending.threadId)).toEqual({
    id: pending.id,
    version: 1,
  });
  expect(
    albumChangePreviewReference(
      { ...message, senderType: 'user' },
      pending.threadId,
    ),
  ).toBeNull();
  expect(
    albumChangePreviewReference(
      { ...message, recalledAt: '2026-12-01' },
      pending.threadId,
    ),
  ).toBeNull();
  expect(
    albumChangePreviewReference(
      { ...message, metadata: { ...message.metadata, forwarded: true } },
      pending.threadId,
    ),
  ).toBeNull();
  expect(() =>
    parseAlbumChangePreview({
      ...pending,
      allowedActions: ['confirm', 'confirm'],
    }),
  ).toThrow();
  expect(() =>
    parseAlbumChangePreview({ ...confirmed, allowedActions: ['confirm'] }),
  ).toThrow();
  expect(() =>
    parseAlbumChangePreview({
      ...pending,
      snapshot: { ...pending.snapshot, visibility: 'invalid' },
    }),
  ).toThrow();
  expect(
    parseAlbumChangePreview({ ...rejected, status: 'changed' }).status,
  ).toBe('changed');
});

test('photo reference labels keep the API UTF-16 limit without slicing a character in half', () => {
  const leading = 'a'.repeat(159);
  expect(albumChangeReferenceTitle(leading + '📷.jpg')).toBe(leading);
  expect(albumChangeReferenceTitle('📷'.repeat(90))).toBe('📷'.repeat(80));
});

test('preview API negotiates the active account and rejects a mismatched confirmation receipt', async () => {
  await expect(albumChangeApi.get('other-token', pending.id)).rejects.toThrow();
  expect(api).not.toHaveBeenCalled();
  api.mockResolvedValue({ ...confirmed, result: { albumId: pending.id } });
  await expect(
    albumChangeApi.decide(token, pending, 'confirm'),
  ).rejects.toThrow();
  expect(api.mock.calls[0]).toEqual([
    `/api/album-change-previews/${pending.id}/confirm`,
    {
      method: 'POST',
      token,
      headers: { 'X-Miaoxun-Album-Changes': '1' },
      body: {
        revision: 1,
        snapshotHash: pending.snapshotHash,
        idempotencyKey: `album-rename:${pending.id}:1`,
      },
    },
  ]);
});

test('move photo cards show the exact destination and reject a mismatched receipt', async () => {
  const receipt = {
    ...confirmed,
    kind: 'move_photo',
    result: { mediaId: photoId, albumId: pending.id },
  };
  api
    .mockResolvedValueOnce(movePhoto)
    .mockResolvedValueOnce(receipt)
    .mockResolvedValueOnce(movePhoto);
  const onApplied = jest.fn();
  await mount({ onApplied });
  const rendered = JSON.stringify(renderer?.toJSON());
  expect(rendered).toContain('rome.jpg');
  expect(rendered).toContain('未归入相册');
  expect(rendered).toContain('目标相册可见性：私密');
  await act(async () => action('album-move-photo-confirm')?.props.onPress());
  expect(onApplied).not.toHaveBeenCalled();
  expect(action('album-move-photo-confirm')?.props.label).toBe('重试移动照片');
  expect(() =>
    parseAlbumChangePreview({
      ...movePhoto,
      snapshot: {
        ...movePhoto.snapshot,
        targetAlbum: {
          ...movePhoto.snapshot.targetAlbum,
          visibility: 'friends',
        },
      },
    }),
  ).toThrow();
});

test('append tags preview shows all three lists, preserves existing tags, then reports confirmed', async () => {
  api.mockResolvedValueOnce(appendTags).mockResolvedValueOnce({
    ...confirmed,
    kind: 'append_tags',
    result: { mediaId: photoId },
  });
  const onApplied = jest.fn();
  await mount({ onApplied });
  const rendered = JSON.stringify(renderer?.toJSON());
  for (const label of ['原有标签', '将追加', '保存后标签', '旧标签', '相册'])
    expect(rendered).toContain(label);
  expect(() =>
    parseAlbumChangePreview({
      ...appendTags,
      snapshot: { ...appendTags.snapshot, finalTags: ['相册'] },
    }),
  ).toThrow();
  await act(async () => action('album-append-tags-confirm')?.props.onPress());
  expect(onApplied).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(renderer?.toJSON())).toContain('已追加标签');
});

test('Station photo selection accepts only uploaded owner images with an available file', async () => {
  const photo = {
    id: photoId,
    userId: 'owner',
    kind: 'image',
    status: 'uploaded',
    storageKey: 'fixture',
    originalFilename: 'rome.jpg',
  };
  api.mockResolvedValueOnce([
    photo,
    { ...photo, id: pending.id, kind: 'video' },
    { ...photo, id: pending.threadId, status: 'pending_upload' },
    { ...photo, id: pending.outputMessageId, storageKey: '' },
  ]);
  await expect(
    stationContentApi.listRecentOwnedPhotos(token, 'owner'),
  ).resolves.toEqual([
    { id: photoId, userId: 'owner', originalFilename: 'rome.jpg' },
  ]);
  api.mockResolvedValueOnce([{ ...photo, userId: 'another-user' }]);
  await expect(
    stationContentApi.listRecentOwnedPhotos(token, 'owner'),
  ).rejects.toThrow();
});

test('recovery after a lost commit response reads the receipt without repeating the mutation', async () => {
  const error = new MiaoxunApiError('offline', { isNetworkError: true });
  api
    .mockResolvedValueOnce(pending)
    .mockRejectedValueOnce(error)
    .mockResolvedValueOnce(confirmed);
  const onApplied = jest.fn();
  await mount({ onApplied });
  await act(async () => confirm()?.props.onPress());
  expect(api.mock.calls.map(([, options]) => options?.method || 'GET')).toEqual(
    ['GET', 'POST', 'GET'],
  );
  expect(onApplied).toHaveBeenCalledTimes(1);
  expect(confirm()).toBeUndefined();
  expect(reject()).toBeUndefined();
});

test('a still-pending proposal retries the exact original decision and keeps the opposite action disabled', async () => {
  api
    .mockResolvedValueOnce(pending)
    .mockRejectedValueOnce(
      new MiaoxunApiError('offline', { isNetworkError: true }),
    )
    .mockResolvedValueOnce(pending)
    .mockResolvedValueOnce(confirmed);
  await mount();
  await act(async () => confirm()?.props.onPress());
  expect(refresh()).toBeDefined();
  expect(reject()?.props.disabled).toBe(true);
  expect(confirm()?.props.label).toBe('重试确认改名');
  await act(async () => confirm()?.props.onPress());
  const posts = api.mock.calls.filter(
    ([, options]) => options?.method === 'POST',
  );
  expect(posts).toHaveLength(2);
  expect(posts[1]).toEqual(posts[0]);
  expect(confirm()).toBeUndefined();
});

test('rejection writes only the current revision and never reports a rename', async () => {
  api.mockResolvedValueOnce(pending).mockResolvedValueOnce(rejected);
  const onApplied = jest.fn();
  await mount({ onApplied });
  await act(async () => reject()?.props.onPress());
  expect(api.mock.calls[1][0]).toBe(
    `/api/album-change-previews/${pending.id}/reject`,
  );
  expect(api.mock.calls[1][1]?.body).toEqual({ revision: 1 });
  expect(onApplied).not.toHaveBeenCalled();
  expect(confirm()).toBeUndefined();
});

test('a paused proposal preserves review and cancellation with no confirmation action', async () => {
  api
    .mockResolvedValueOnce({ ...pending, allowedActions: ['reject'] })
    .mockResolvedValueOnce(rejected);
  await mount();
  expect(confirm()).toBeUndefined();
  expect(reject()?.props.disabled).toBe(false);
  expect(refresh()).toBeDefined();
  expect(JSON.stringify(renderer?.toJSON())).toContain('改名暂时停用');
  await act(async () => reject()?.props.onPress());
  expect(api.mock.calls[1][0]).toBe(
    `/api/album-change-previews/${pending.id}/reject`,
  );
});

test('pausing after a lost confirmation makes an unchanged proposal cancellable', async () => {
  api
    .mockResolvedValueOnce(pending)
    .mockRejectedValueOnce(
      new MiaoxunApiError('offline', { isNetworkError: true }),
    )
    .mockResolvedValueOnce({ ...pending, allowedActions: ['reject'] });
  await mount();
  await act(async () => confirm()?.props.onPress());
  expect(confirm()).toBeUndefined();
  expect(reject()?.props.disabled).toBe(false);
});

test('a stale confirmation displays the changed proposal and closes both actions', async () => {
  api
    .mockResolvedValueOnce(pending)
    .mockRejectedValueOnce(
      new MiaoxunApiError('changed', {
        status: 409,
        code: 'ALBUM_CHANGE_CHANGED',
      }),
    )
    .mockResolvedValueOnce({ ...rejected, status: 'changed' });
  const onApplied = jest.fn();
  await mount({ onApplied });
  await act(async () => confirm()?.props.onPress());
  expect(confirm()).toBeUndefined();
  expect(reject()).toBeUndefined();
  expect(JSON.stringify(renderer?.toJSON())).toContain('相册已有变化');
  expect(onApplied).not.toHaveBeenCalled();
});

test('a late preview read cannot show a prior account or conversation proposal', async () => {
  let resolve: (value: unknown) => void = () => undefined;
  api.mockImplementationOnce(
    () =>
      new Promise(done => {
        resolve = done;
      }),
  );
  await mount();
  await act(async () => {
    renderer?.update(
      <AlbumChangeMessageCard {...defaultProps} active={false} />,
    );
    resolve(pending);
  });
  expect(confirm()).toBeUndefined();
  expect(JSON.stringify(renderer?.toJSON())).not.toContain('旧册');
});
