import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { StationMediaAssetDTO } from '../../models/api';
import { stationContentApi } from '../../services/api/stationContentApi';
import { pickStationPhotoFromLibrary } from '../../services/stationMediaPicker';
import { appErrorText, textFor } from '../../shared/i18n';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { SecondFloorTheme } from './secondFloorTheme';
import { Language, useMiaoxunSession } from '../session/useMiaoxunSession';
import { SecondFloorPageScrollProps } from './secondFloorScroll';
import { SecondFloorAlbumList } from './SecondFloorAlbumList';
import { SecondFloorAlbumDetail } from './SecondFloorAlbumDetail';
import type { UIComponentPreference } from '../../models/uiPreferences';
import { StationContentManageSheet } from '../station/StationContentManageSheet';
import {
  StationCreatePayload,
  StationCreateSheet,
} from '../station/StationCreateSheet';

type AlbumPhotos = {
  scope: object;
  loading: boolean;
  error: boolean;
  items: StationMediaAssetDTO[];
};

export function SecondFloorAlbums({
  header,
  theme,
  language,
  session,
  uploadPreference,
  buttonScale,
  onBusyChange,
  scrollProps,
}: {
  header?: React.ReactNode;
  theme: SecondFloorTheme;
  language: Language;
  session: ReturnType<typeof useMiaoxunSession>;
  uploadPreference?: UIComponentPreference;
  buttonScale?: number;
  onBusyChange?: (busy: boolean) => void;
  scrollProps?: SecondFloorPageScrollProps;
}) {
  const { colors, v6, xun } = theme;
  const [page, setPage] = useState<'list' | 'create' | 'detail' | 'edit'>(
    'list',
  );
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [loadedPhotos, setLoadedPhotos] = useState<AlbumPhotos>();
  const [photoRevision, retryPhotos] = useState(0);
  const managedAlbumId = page === 'detail' || page === 'edit' ? albumId : null;
  const token = session.token;
  const albumOwnerId = session.stationContent.albums.find(
    album => album.id === managedAlbumId,
  )?.userId;
  const albumScope = useMemo(
    () => ({ token, albumId: managedAlbumId, ownerId: albumOwnerId }),
    [albumOwnerId, managedAlbumId, token],
  );
  const isCurrentAlbum = useCurrentScope(albumScope);
  const albumPhotos =
    loadedPhotos?.scope === albumScope ? loadedPhotos : undefined;
  const refreshPhotos = () => retryPhotos(revision => revision + 1);
  const pending = useRef(false);
  const alive = useRef(true);
  const createdAlbum = useRef<string | null>(null);

  const setPending = (value: boolean) => {
    pending.current = value;
    if (alive.current) {
      setBusy(value);
      onBusyChange?.(value);
    }
  };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!managedAlbumId || !albumOwnerId || !token) {
      setLoadedPhotos(undefined);
      return;
    }
    const controller = new AbortController();
    setLoadedPhotos(previous => ({
      scope: albumScope,
      loading: true,
      error: false,
      items: previous?.scope === albumScope ? previous.items : [],
    }));
    stationContentApi
      .listOwnedAlbumPhotos(
        token,
        albumOwnerId,
        managedAlbumId,
        controller.signal,
      )
      .then(items => {
        if (controller.signal.aborted || !isCurrentAlbum()) return;
        setLoadedPhotos({
          scope: albumScope,
          loading: false,
          error: false,
          items,
        });
      })
      .catch(() => {
        if (controller.signal.aborted || !isCurrentAlbum()) return;
        setLoadedPhotos(previous => ({
          scope: albumScope,
          loading: false,
          error: true,
          items: previous?.scope === albumScope ? previous.items : [],
        }));
      });
    return () => controller.abort();
  }, [
    albumOwnerId,
    albumScope,
    isCurrentAlbum,
    managedAlbumId,
    photoRevision,
    token,
  ]);

  const reportError = (error: unknown) => {
    if (alive.current)
      setMessage(
        appErrorText(language, error, '相册操作失败', 'Album action failed'),
      );
  };
  const create = async (payload: StationCreatePayload) => {
    if (!alive.current || payload.kind !== 'album' || pending.current) return;
    setPending(true);
    setMessage('');
    try {
      if (!createdAlbum.current) {
        const album = await session.createStationAlbum({
          idempotencyKey: payload.idempotencyKey,
          title: payload.title,
          description: payload.description,
          visibility: payload.visibility,
        });
        createdAlbum.current = album.id;
      }
      for (let index = 0; index < payload.media.length; index += 1) {
        if (!alive.current) return;
        const media = payload.media[index];
        await session.createStationMediaAsset({
          albumId: createdAlbum.current,
          kind: 'image',
          originalFilename: media.originalFilename,
          mimeType: media.mimeType,
          byteSize: media.byteSize,
          width: media.width,
          height: media.height,
          localMedia: media,
        });
      }
      if (alive.current) {
        setAlbumId(createdAlbum.current);
        setPage('detail');
        createdAlbum.current = null;
      }
    } catch (error) {
      reportError(error);
      if (alive.current && createdAlbum.current) {
        setAlbumId(createdAlbum.current);
        setPage('detail');
        setMessage(
          textFor(
            language,
            '相册已保存，部分照片未完成上传。请在相册中检查后继续添加。',
            'Album saved. Some photos were not uploaded. Review the album before adding more.',
          ) +
            ' ' +
            appErrorText(language, error, '上传失败', 'Upload failed'),
        );
        createdAlbum.current = null;
      }
    } finally {
      setPending(false);
    }
  };
  const addPhoto = async (targetId: string) => {
    if (!alive.current || pending.current) return;
    setPending(true);
    setMessage('');
    try {
      const media = await pickStationPhotoFromLibrary();
      if (!media || !isCurrentAlbum()) return;
      await session.createStationMediaAsset({
        albumId: targetId,
        kind: 'image',
        originalFilename: media.originalFilename,
        mimeType: media.mimeType,
        byteSize: media.byteSize,
        width: media.width,
        height: media.height,
        localMedia: media,
      });
      if (isCurrentAlbum()) refreshPhotos();
    } catch (error) {
      if (isCurrentAlbum()) reportError(error);
    } finally {
      setPending(false);
    }
  };
  const withPending = async <T,>(work: () => Promise<T>): Promise<T> => {
    if (!alive.current || pending.current)
      throw new Error(
        textFor(
          language,
          '请等待当前相册操作完成',
          'Wait for the current album action to finish.',
        ),
      );
    setPending(true);
    try {
      return await work();
    } finally {
      setPending(false);
    }
  };
  const refreshAlbumSummary = () => {
    session.refreshStationContent().catch(error => {
      if (isCurrentAlbum()) reportError(error);
    });
  };
  const removePhotos = async (ids: string[]) =>
    withPending(async () => {
      setMessage('');
      const failed: string[] = [];
      const removed = new Set<string>();
      for (const id of ids) {
        if (!isCurrentAlbum()) return failed;
        try {
          await session.deleteStationMediaAsset(id);
          removed.add(id);
        } catch (error) {
          failed.push(id);
          if (isCurrentAlbum()) reportError(error);
        }
      }
      if (isCurrentAlbum()) {
        setLoadedPhotos(previous =>
          previous
            ? {
                ...previous,
                items: previous.items.filter(item => !removed.has(item.id)),
              }
            : previous,
        );
        refreshPhotos();
        if (removed.size > 0) refreshAlbumSummary();
      }
      return failed;
    });

  const managedSession = {
    ...session,
    updateStationAlbum: (
      ...args: Parameters<typeof session.updateStationAlbum>
    ) => withPending(() => session.updateStationAlbum(...args)),
    deleteStationAlbum: (
      ...args: Parameters<typeof session.deleteStationAlbum>
    ) => withPending(() => session.deleteStationAlbum(...args)),
    deleteStationMediaAsset: (
      ...args: Parameters<typeof session.deleteStationMediaAsset>
    ) =>
      withPending(async () => {
        await session.deleteStationMediaAsset(...args);
        if (isCurrentAlbum()) {
          setLoadedPhotos(previous =>
            previous
              ? {
                  ...previous,
                  items: previous.items.filter(item => item.id !== args[0]),
                }
              : previous,
          );
          refreshPhotos();
          refreshAlbumSummary();
        }
      }),
  };
  return (
    <View
      style={[
        s.screen,
        {
          backgroundColor: v6 || xun ? colors.background : colors.surface,
        },
      ]}
    >
      {page !== 'list' && header ? (
        <View style={s.flowHeader}>{header}</View>
      ) : null}
      {busy && page !== 'create' ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[s.message, { color: colors.secondaryText }]}
        >
          {textFor(
            language,
            '正在保存相册，请稍候',
            'Saving album. Please wait.',
          )}
        </Text>
      ) : null}
      {message ? (
        <Text
          accessibilityRole="alert"
          style={[s.message, { color: colors.rose }]}
        >
          {message}
        </Text>
      ) : null}
      {page === 'list' ? (
        <SecondFloorAlbumList
          header={header}
          theme={theme}
          language={language}
          token={session.token}
          albums={session.stationContent.albums}
          mediaAssets={session.stationContent.mediaAssets}
          uploadPreference={uploadPreference}
          uiPreferences={session.uiPreferences}
          buttonScale={buttonScale}
          onCreate={() => {
            createdAlbum.current = null;
            setMessage('');
            setPage('create');
          }}
          onOpen={id => {
            setMessage('');
            setAlbumId(id);
            setPage('detail');
          }}
          onEdit={id => {
            setMessage('');
            setAlbumId(id);
            setPage('edit');
          }}
          scrollProps={scrollProps}
        />
      ) : null}
      {page === 'create' ? (
        <StationCreateSheet
          kind="album"
          fullScreen
          palette={colors}
          language={language}
          isSaving={busy}
          progressText={textFor(
            language,
            '正在保存所选照片',
            'Saving selected photos',
          )}
          onActionError={reportError}
          onBack={() => {
            if (!pending.current) setPage('list');
          }}
          onSubmit={create}
        />
      ) : null}
      {(page === 'detail' || page === 'edit') && albumId ? (
        <StationContentManageSheet
          target={{ kind: 'album', id: albumId }}
          palette={colors}
          language={language}
          token={session.token}
          stationContent={session.stationContent}
          session={managedSession}
          mode={page}
          albumMediaOverride={{
            items: albumPhotos?.items ?? [],
            loading: albumPhotos?.loading ?? true,
            error: albumPhotos?.error ?? false,
            onRetry: refreshPhotos,
          }}
          renderAlbumDetail={album => (
            <SecondFloorAlbumDetail
              key={`${album.userId}:${album.id}`}
              album={album}
              photos={albumPhotos?.items ?? []}
              loading={albumPhotos?.loading ?? true}
              loadError={albumPhotos?.error ?? false}
              busy={busy}
              token={token}
              language={language}
              palette={colors}
              onBack={() => {
                if (pending.current) return;
                setMessage('');
                setPage('list');
              }}
              onEdit={() => setPage('edit')}
              onReload={refreshPhotos}
              onRename={title =>
                withPending(async () => {
                  setMessage('');
                  await session.updateStationAlbum(album.id, { title });
                })
              }
              onDeletePhotos={removePhotos}
              onActionError={reportError}
            />
          )}
          onEdit={() => setPage('edit')}
          onAddAlbumMedia={id => {
            addPhoto(id);
          }}
          onBack={() => {
            if (pending.current) return;
            setMessage('');
            setPage(page === 'edit' ? 'detail' : 'list');
          }}
          onDeleted={() => setPage('list')}
          onActionMessage={setMessage}
          onActionError={reportError}
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  flowHeader: { paddingTop: 8, paddingHorizontal: 17 },
  message: { padding: 12 },
});
