import {
  AlbumChangeDecision,
  PendingAlbumChange,
  albumChangeReceiptMatches,
  parseAlbumChangePreview,
} from '../../models/albumChangePreview';
import { albumChangesHeaders, supportsAlbumChanges } from '../aiContract';
import { request } from './http';

const previewPath = (id: string) =>
  `/api/album-change-previews/${encodeURIComponent(id)}`;

function requireAlbumChanges(token: string) {
  if (!supportsAlbumChanges(token))
    throw new Error('当前服务器尚未支持相册操作确认。');
}

export const albumChangeApi = {
  async get(token: string, id: string) {
    requireAlbumChanges(token);
    return parseAlbumChangePreview(
      await request<unknown>(previewPath(id), {
        token,
        headers: albumChangesHeaders,
      }),
    );
  },
  async decide(
    token: string,
    preview: PendingAlbumChange,
    operation: AlbumChangeDecision,
  ) {
    requireAlbumChanges(token);
    const { id, revision, snapshotHash } = preview;
    const confirmed = operation === 'confirm';
    const next = parseAlbumChangePreview(
      await request<unknown>(`${previewPath(id)}/${operation}`, {
        method: 'POST',
        token,
        headers: albumChangesHeaders,
        body: confirmed
          ? {
              revision,
              snapshotHash,
              idempotencyKey: `album-${preview.kind.replaceAll(
                '_',
                '-',
              )}:${id}:${revision}`,
            }
          : { revision },
      }),
    );
    if (
      next.id !== id ||
      next.revision !== revision + 1 ||
      next.snapshotHash !== snapshotHash ||
      next.kind !== preview.kind ||
      next.threadId !== preview.threadId ||
      next.outputMessageId !== preview.outputMessageId ||
      next.status !== (confirmed ? 'confirmed' : 'rejected') ||
      (next.status === 'confirmed' && !albumChangeReceiptMatches(preview, next))
    )
      throw new Error('相册操作回执与当前提案不一致，请刷新查看。');
    return next;
  },
};
