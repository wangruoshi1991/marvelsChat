import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { choose } from '../../shared/dialog';
import { MiaoxunApiError } from '../../services/api/http';
import { stationContentApi } from '../../services/api/stationContentApi';
import { saveComicImageToLibrary } from '../../services/comicMediaLibrary';
import { buildStationMediaFileUrl } from '../../services/stationMediaUrl';
import { textFor } from '../../shared/i18n';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { useReduceMotion } from '../../shared/useReduceMotion';
import { ChatAttachmentViewer } from '../messages/ChatAttachmentViewer';
import type { Language } from '../session/sessionTypes';

type Photo = { id: string; filename: string };

export type StationPhotoViewerProps = {
  photos: Photo[];
  initialId: string;
  token: string;
  language: Language;
  onClose: () => void;
  onUnavailable: (id: string) => void;
};

export function StationPhotoViewer({
  photos,
  initialId,
  token,
  language,
  onClose,
  onUnavailable,
}: StationPhotoViewerProps) {
  const reduceMotion = useReduceMotion();
  const scope = useMemo(() => ({ token, initialId }), [token, initialId]);
  const isCurrentScope = useCurrentScope(scope);
  const [selectedId, setSelectedId] = useState(initialId);
  const activeId = useRef(initialId);
  const [saving, setSaving] = useState<ReadonlySet<string>>(() => new Set());
  const savingIds = useRef(new Set<string>()).current;
  const [notice, setNotice] = useState<{ id: string; message: string }>();
  useLayoutEffect(() => {
    activeId.current = initialId;
    setSelectedId(initialId);
    setNotice(undefined);
    setSaving(new Set());
    return () => savingIds.clear();
  }, [scope, initialId, savingIds]);

  const index = photos.findIndex(photo => photo.id === selectedId);
  const photo = photos[index];
  if (!photo) return null;

  const t = (zh: string, en: string) => textFor(language, zh, en);
  const save = async (id: string) => {
    if (!isCurrentScope() || activeId.current !== id || savingIds.has(id))
      return;

    savingIds.add(id);
    setSaving(new Set(savingIds));
    setNotice(undefined);
    try {
      await saveComicImageToLibrary({ mediaAssetId: id, token });
      if (isCurrentScope() && activeId.current === id)
        setNotice({
          id,
          message: t('图片已保存到系统相册。', 'Image saved to Photos.'),
        });
    } catch (issue) {
      if (isCurrentScope() && activeId.current === id)
        setNotice({
          id,
          message:
            issue instanceof Error
              ? issue.message
              : t(
                  '保存图片失败，请重试。',
                  'Unable to save the image. Try again.',
                ),
        });
    } finally {
      if (isCurrentScope()) {
        savingIds.delete(id);
        setSaving(new Set(savingIds));
      }
    }
  };

  return (
    <ChatAttachmentViewer
      images={photos}
      index={index}
      language={language}
      reduceMotion={reduceMotion}
      saving={saving.has(photo.id)}
      notice={notice?.id === photo.id ? notice.message : null}
      sourceFor={image => ({
        uri: buildStationMediaFileUrl(image.id),
        headers: { Authorization: `Bearer ${token}` },
      })}
      onSelect={next => {
        const nextPhoto = photos[next];
        if (!nextPhoto || !isCurrentScope()) return;
        activeId.current = nextPhoto.id;
        setSelectedId(nextPhoto.id);
        setNotice(undefined);
      }}
      onActions={() =>
        choose({
          title: t('图片操作', 'Image actions'),
          buttons: [
            {
              text: t('保存到相册', 'Save to Photos'),
              onPress: () => {
                save(photo.id).catch(() => undefined);
              },
            },
            { text: t('取消', 'Cancel'), style: 'cancel' },
          ],
          options: { cancelable: true },
        })
      }
      onImageError={async image => {
        try {
          const asset = await stationContentApi.stationMediaAsset(
            token,
            image.id,
          );
          if (
            isCurrentScope() &&
            activeId.current === image.id &&
            (asset.kind !== 'image' || asset.status !== 'uploaded')
          )
            onUnavailable(image.id);
        } catch (issue) {
          if (
            isCurrentScope() &&
            activeId.current === image.id &&
            issue instanceof MiaoxunApiError &&
            [404, 409].includes(issue.status ?? 0)
          )
            onUnavailable(image.id);
        }
      }}
      onClose={onClose}
    />
  );
}
