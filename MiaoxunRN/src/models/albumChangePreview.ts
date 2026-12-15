import type { MessageDTO, StationVisibility } from './api';
import type { AlbumChangePreviewRef } from './messagePreview';

export type { AlbumChangePreviewRef } from './messagePreview';
export type AlbumChangeDecision = 'confirm' | 'reject';

type RenameSnapshot = {
  albumId: string;
  oldTitle: string;
  newTitle: string;
  visibility: StationVisibility;
};
type PrivateAlbum = { id: string; title: string; visibility: 'private' };
type MoveSnapshot = {
  mediaId: string;
  filename: string;
  sourceAlbum: PrivateAlbum | null;
  targetAlbum: PrivateAlbum;
};
type AppendTagsSnapshot = {
  mediaId: string;
  filename: string;
  existingTags: string[];
  addedTags: string[];
  finalTags: string[];
};
type AlbumChangeKind = 'rename' | 'move_photo' | 'append_tags';
type PreviewIdentity = AlbumChangePreviewRef & {
  revision: number;
  snapshotHash: string;
  threadId: string;
  outputMessageId: string;
  expiresAt: string;
};
export type PendingAlbumChange = PreviewIdentity & {
  status: 'pending';
  result: null;
  allowedActions: AlbumChangeDecision[];
} & (
    | { kind: 'rename'; snapshot: RenameSnapshot }
    | { kind: 'move_photo'; snapshot: MoveSnapshot }
    | { kind: 'append_tags'; snapshot: AppendTagsSnapshot }
  );
type ConfirmedAlbumChange = PreviewIdentity & {
  status: 'confirmed';
  snapshot: null;
  allowedActions: [];
} & (
    | { kind: 'rename'; result: { albumId: string } }
    | { kind: 'move_photo'; result: { mediaId: string; albumId: string } }
    | { kind: 'append_tags'; result: { mediaId: string } }
  );
export type AlbumChangePreview =
  | PendingAlbumChange
  | ConfirmedAlbumChange
  | (PreviewIdentity & {
      kind: AlbumChangeKind;
      status: 'rejected' | 'expired' | 'superseded' | 'changed' | 'revoked';
      snapshot: null;
      result: null;
      allowedActions: [];
    });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));
const isUuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
    value,
  );
const isTitle = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 120 && Boolean(value.trim());
const isPrivateAlbum = (value: unknown): value is PrivateAlbum =>
  isRecord(value) &&
  isUuid(value.id) &&
  isTitle(value.title) &&
  value.visibility === 'private';
const isTags = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= 12 &&
  value.every(
    tag => typeof tag === 'string' && tag.length <= 40 && Boolean(tag.trim()),
  );
const invalid = () => new Error('相册提案数据无效，请刷新查看。');

export function albumChangeReferenceTitle(value: string): string {
  let title = '';
  for (const character of value.trim()) {
    if (title.length + character.length > 160) break;
    title += character;
  }
  return title;
}

export function albumChangePreviewReference(
  message: Pick<
    MessageDTO,
    'threadId' | 'senderType' | 'metadata' | 'deletedAt' | 'recalledAt'
  > & { localStatus?: string },
  threadId: string,
): AlbumChangePreviewRef | null {
  const reference = message.metadata?.albumChangePreview;
  if (
    message.threadId !== threadId ||
    message.senderType !== 'agent' ||
    message.deletedAt ||
    message.recalledAt ||
    message.localStatus ||
    message.metadata?.forwarded ||
    reference?.version !== 1 ||
    !isUuid(reference.id)
  )
    return null;
  return { version: 1, id: reference.id };
}

export function parseAlbumChangePreview(value: unknown): AlbumChangePreview {
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    (value.kind !== 'rename' &&
      value.kind !== 'move_photo' &&
      value.kind !== 'append_tags') ||
    !isUuid(value.id) ||
    !isUuid(value.threadId) ||
    !isUuid(value.outputMessageId) ||
    typeof value.revision !== 'number' ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 1 ||
    typeof value.snapshotHash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.snapshotHash) ||
    typeof value.expiresAt !== 'string' ||
    !Number.isFinite(Date.parse(value.expiresAt)) ||
    !Array.isArray(value.allowedActions)
  )
    throw invalid();
  const { kind, status, snapshot, result, allowedActions } = value;
  const identity: PreviewIdentity = {
    version: 1,
    id: value.id,
    revision: value.revision,
    snapshotHash: value.snapshotHash,
    threadId: value.threadId,
    outputMessageId: value.outputMessageId,
    expiresAt: value.expiresAt,
  };
  if (status === 'pending') {
    if (
      !isRecord(snapshot) ||
      result !== null ||
      !allowedActions.includes('reject') ||
      allowedActions.length !== (allowedActions.includes('confirm') ? 2 : 1)
    )
      throw invalid();
    const pending = {
      ...identity,
      status,
      result: null,
      allowedActions: allowedActions.includes('confirm')
        ? (['confirm', 'reject'] as AlbumChangeDecision[])
        : (['reject'] as AlbumChangeDecision[]),
    };
    if (kind === 'rename') {
      const { albumId, oldTitle, newTitle, visibility } = snapshot;
      if (
        !isUuid(albumId) ||
        !isTitle(oldTitle) ||
        !isTitle(newTitle) ||
        oldTitle === newTitle ||
        (visibility !== 'private' &&
          visibility !== 'friends' &&
          visibility !== 'public')
      )
        throw invalid();
      return {
        ...pending,
        status,
        kind,
        snapshot: { albumId, oldTitle, newTitle, visibility },
      };
    }
    const { mediaId, filename } = snapshot;
    if (
      !isUuid(mediaId) ||
      typeof filename !== 'string' ||
      filename.length > 180
    )
      throw invalid();
    if (kind === 'move_photo') {
      const { sourceAlbum, targetAlbum } = snapshot;
      if (
        !isPrivateAlbum(targetAlbum) ||
        (sourceAlbum !== null &&
          (!isPrivateAlbum(sourceAlbum) || sourceAlbum.id === targetAlbum.id))
      )
        throw invalid();
      const projectAlbum = ({ id, title, visibility }: PrivateAlbum) => ({
        id,
        title,
        visibility,
      });
      return {
        ...pending,
        status,
        kind,
        snapshot: {
          mediaId,
          filename,
          sourceAlbum: sourceAlbum && projectAlbum(sourceAlbum),
          targetAlbum: projectAlbum(targetAlbum),
        },
      };
    }
    const { existingTags, addedTags, finalTags } = snapshot;
    if (
      !isTags(existingTags) ||
      !isTags(addedTags) ||
      !addedTags.length ||
      !isTags(finalTags) ||
      finalTags.length !== existingTags.length + addedTags.length ||
      ![...existingTags, ...addedTags].every(
        (tag, index) => tag === finalTags[index],
      ) ||
      new Set(addedTags).size !== addedTags.length ||
      addedTags.some(tag => existingTags.includes(tag))
    )
      throw invalid();
    return {
      ...pending,
      status,
      kind,
      snapshot: { mediaId, filename, existingTags, addedTags, finalTags },
    };
  }
  if (allowedActions.length || snapshot !== null) throw invalid();
  if (status === 'confirmed' && isRecord(result)) {
    const receipt = { ...identity, status, snapshot, allowedActions: [] as [] };
    if (kind === 'rename' && isUuid(result.albumId))
      return { ...receipt, status, kind, result: { albumId: result.albumId } };
    if (
      kind === 'move_photo' &&
      isUuid(result.mediaId) &&
      isUuid(result.albumId)
    )
      return {
        ...receipt,
        status,
        kind,
        result: { mediaId: result.mediaId, albumId: result.albumId },
      };
    if (kind === 'append_tags' && isUuid(result.mediaId))
      return { ...receipt, status, kind, result: { mediaId: result.mediaId } };
  }
  if (
    result === null &&
    (status === 'rejected' ||
      status === 'expired' ||
      status === 'superseded' ||
      status === 'changed' ||
      status === 'revoked')
  )
    return { ...identity, kind, status, snapshot, result, allowedActions: [] };
  throw invalid();
}

export function albumChangeReceiptMatches(
  previous: PendingAlbumChange,
  next: ConfirmedAlbumChange,
) {
  if (previous.kind === 'rename' && next.kind === 'rename')
    return previous.snapshot.albumId === next.result.albumId;
  if (previous.kind === 'move_photo' && next.kind === 'move_photo')
    return (
      previous.snapshot.mediaId === next.result.mediaId &&
      previous.snapshot.targetAlbum.id === next.result.albumId
    );
  return (
    previous.kind === 'append_tags' &&
    next.kind === 'append_tags' &&
    previous.snapshot.mediaId === next.result.mediaId
  );
}
