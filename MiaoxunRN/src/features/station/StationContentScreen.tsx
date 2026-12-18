import React, { useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { choose } from '../../shared/dialog';
import {
  useIsFocused,
  useNavigation,
  usePreventRemove,
} from '@react-navigation/native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import {
  pickStationPhotoFromLibrary,
  takeStationPhoto,
} from '../../services/stationMediaPicker';
import { textFor } from '../../shared/i18n';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import { styles } from '../../shared/styles';
import type { ThemeColors } from '../../shared/theme';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { useMiaoxunSession } from '../session';
import { StationContentListScreen } from './StationContentListScreen';
import { StationContentManageSheet } from './StationContentManageSheet';
import {
  StationCreateSheet,
  type StationCreatePayload,
} from './StationCreateSheet';
import { resolveStationColors } from './stationTheme';
import type {
  StationContentEntry,
  StationContentListKind,
  StationManageTarget,
} from './stationTypes';

type ContentDetail =
  | { type: 'create'; kind: StationContentListKind; returnTo: 'home' | 'list' }
  | { type: 'detail'; target: StationManageTarget; returnTo: 'home' | 'list' }
  | {
      type: 'edit';
      target: StationManageTarget;
      returnTo: 'home' | 'list';
      backTo: 'detail' | 'list';
    };

export type StationContentScreenProps = {
  entry: StationContentEntry;
  session: ReturnType<typeof useMiaoxunSession>;
  palette: ThemeColors;
  callOwnsBack: boolean;
  voiceCallOverlay?: React.ReactNode;
  onSaved: () => void;
  onActionMessage: (message: string) => void;
  onActionError: (error: unknown) => void;
};

export function StationContentScreen({
  entry,
  session,
  palette,
  callOwnsBack,
  voiceCallOverlay,
  onSaved,
  onActionMessage,
  onActionError,
}: StationContentScreenProps) {
  const language = session.language;
  const navigation = useNavigation();
  const focused = useIsFocused();
  const tokenAtOpen = useRef(session.token);
  const ownerMatches = Boolean(
    session.token && session.token === tokenAtOpen.current,
  );
  const [contentListDetail, setContentListDetail] =
    useState<ContentDetail | null>(() =>
      entry.type === 'list' ? null : { ...entry, returnTo: 'home' },
    );
  const contentListKind =
    entry.type === 'detail' ? entry.target.kind : entry.kind;
  const [isCreatingStationContent, setIsCreatingStationContent] =
    useState(false);
  const [createProgressText, setCreateProgressText] = useState('');
  const pendingStationCreation = useRef(false);
  const allowRemoval = useRef(false);
  const isStationSessionCurrent = useCurrentScope(
    ownerMatches ? session.token : null,
  );
  const isViewCurrent = useCurrentScope(contentListDetail);
  const isTargetCurrent = useCurrentScope(
    contentListDetail && contentListDetail.type !== 'create'
      ? contentListDetail.target
      : null,
  );
  const isCurrentSession = () => ownerMatches && isStationSessionCurrent();
  const isCurrent = () => isCurrentSession() && isViewCurrent();
  const canApplyManageResult = () => isCurrentSession() && isTargetCurrent();
  const reportActionMessage = (message: string) => {
    if (isCurrent()) onActionMessage(message);
  };
  const reportActionError = (error: unknown) => {
    if (isCurrent()) onActionError(error);
  };

  const closeWindow = () => {
    if (!isCurrentSession() || !navigation.isFocused()) return;
    allowRemoval.current = true;
    try {
      navigation.goBack();
    } finally {
      allowRemoval.current = false;
    }
  };
  const closeContentDetail = () => {
    if (!isCurrent() || pendingStationCreation.current || callOwnsBack) return;
    if (!contentListDetail) {
      closeWindow();
      return;
    }
    if (contentListDetail.type === 'edit') {
      setContentListDetail(
        contentListDetail.backTo === 'detail'
          ? {
              type: 'detail',
              target: contentListDetail.target,
              returnTo: contentListDetail.returnTo,
            }
          : null,
      );
      return;
    }
    if (contentListDetail.returnTo === 'home') closeWindow();
    else setContentListDetail(null);
  };
  const closeDeletedContent = () => {
    if (!canApplyManageResult()) return;
    if (contentListDetail?.returnTo === 'home') closeWindow();
    else setContentListDetail(null);
  };

  usePreventRemove(ownerMatches && focused, ({ data }) => {
    if (allowRemoval.current || !ownerMatches || data.action.type === 'RESET') {
      navigation.dispatch(data.action);
      return;
    }
    closeContentDetail();
  });
  useAndroidEscape(ownerMatches && focused && !callOwnsBack, () => {
    if (Keyboard.isVisible()) Keyboard.dismiss();
    else closeContentDetail();
  });

  const createStationContent = async (
    payload: Exclude<StationCreatePayload, { kind: 'outfit' }>,
  ) => {
    if (!isCurrent() || pendingStationCreation.current) {
      return;
    }
    pendingStationCreation.current = true;
    setIsCreatingStationContent(true);
    try {
      if (payload.kind === 'diary') {
        await session.createStationDiary({
          title: payload.title,
          body: payload.body,
          mood: payload.mood,
          visibility: payload.visibility,
        });
        reportActionMessage(textFor(language, '日记已保存', 'Diary saved'));
      } else {
        const album = await session.createStationAlbum({
          idempotencyKey: payload.idempotencyKey,
          title: payload.title,
          description: payload.description,
          visibility: payload.visibility,
        });
        try {
          for (let index = 0; index < payload.media.length; index += 1) {
            const media = payload.media[index];
            if (!isCurrent()) return false;
            setCreateProgressText(`${index + 1}/${payload.media.length}`);
            await session.createStationMediaAsset({
              albumId: album.id,
              kind: 'image',
              originalFilename: media.originalFilename,
              mimeType: media.mimeType,
              byteSize: media.byteSize,
              width: media.width,
              height: media.height,
              localMedia: media,
            });
          }
        } catch (error) {
          if (!isCurrent()) return false;
          setContentListDetail({
            type: 'detail',
            target: { kind: 'album', id: album.id },
            returnTo: contentListDetail?.returnTo ?? 'list',
          });
          onActionMessage(
            textFor(
              language,
              '相册已保存，部分照片未完成上传。请在相册中检查后继续添加。',
              'Album saved. Some photos were not uploaded. Review the album before adding more.',
            ),
          );
          onActionError(error);
          return false;
        }
        reportActionMessage(textFor(language, '相册已创建', 'Album created'));
      }
      if (!isCurrent()) return false;
      // Direct creation returns to posts. A list keeps its original Me page.
      if (contentListDetail?.returnTo === 'home') onSaved();
      return true;
    } catch (error) {
      if (isCurrent()) onActionError(error);
      return false;
    } finally {
      pendingStationCreation.current = false;
      if (isCurrent()) {
        setIsCreatingStationContent(false);
        setCreateProgressText('');
      }
    }
  };

  const registerAlbumPhoto = async (
    albumId: string,
    source: 'camera' | 'library',
  ) => {
    if (!isCurrent()) return;
    try {
      const media =
        source === 'camera'
          ? await takeStationPhoto()
          : await pickStationPhotoFromLibrary();
      if (!media || !isCurrent()) {
        return;
      }
      await session.createStationMediaAsset({
        albumId,
        kind: 'image',
        originalFilename: media.originalFilename,
        mimeType: media.mimeType,
        byteSize: media.byteSize,
        width: media.width,
        height: media.height,
        localMedia: media,
      });
      reportActionMessage(textFor(language, '照片已上传', 'Photo uploaded'));
    } catch (error) {
      if (isCurrent()) onActionError(error);
    }
  };

  const openAlbumMediaPicker = (albumId: string) => {
    if (!isCurrent()) return;
    choose({
      title: textFor(language, '添加照片', 'Add Photo'),
      message: textFor(language, '选择照片来源', 'Choose a source'),
      buttons: [
        {
          text: textFor(language, '拍照', 'Camera'),
          onPress: () => {
            registerAlbumPhoto(albumId, 'camera').catch(reportActionError);
          },
        },
        {
          text: textFor(language, '从相册选择', 'Photo Library'),
          onPress: () => {
            registerAlbumPhoto(albumId, 'library').catch(reportActionError);
          },
        },
        { text: textFor(language, '取消', 'Cancel'), style: 'cancel' },
      ],
    });
  };

  if (!ownerMatches) return null;
  return (
    <SafeAreaProvider accessibilityViewIsModal>
      <SafeAreaView
        edges={['top', 'bottom']}
        style={[
          styles.safeArea,
          { backgroundColor: resolveStationColors(palette).surface },
        ]}
      >
        {contentListDetail?.type === 'create' ? (
          <StationCreateSheet
            kind={contentListDetail.kind}
            fullScreen
            palette={palette}
            language={language}
            isSaving={isCreatingStationContent}
            progressText={createProgressText}
            onBack={closeContentDetail}
            onActionError={reportActionError}
            onSubmit={async payload => {
              if (
                payload.kind !== 'outfit' &&
                (await createStationContent(payload))
              ) {
                closeContentDetail();
              }
            }}
          />
        ) : contentListDetail ? (
          <StationContentManageSheet
            target={contentListDetail.target}
            palette={palette}
            language={language}
            token={session.token}
            stationContent={session.stationContent}
            session={session}
            onAddAlbumMedia={openAlbumMediaPicker}
            mode={contentListDetail.type}
            onEdit={
              contentListDetail.type === 'detail'
                ? () => {
                    if (isCurrent())
                      setContentListDetail({
                        ...contentListDetail,
                        type: 'edit',
                        backTo: 'detail',
                      });
                  }
                : undefined
            }
            onBack={closeContentDetail}
            onDeleted={closeDeletedContent}
            onActionMessage={message => {
              if (canApplyManageResult()) onActionMessage(message);
            }}
            onActionError={error => {
              if (canApplyManageResult()) onActionError(error);
            }}
          />
        ) : (
          <StationContentListScreen
            kind={contentListKind}
            albums={session.stationContent.albums}
            diaryEntries={session.stationContent.diaryEntries}
            language={language}
            mediaAssets={session.stationContent.mediaAssets}
            onBack={closeContentDetail}
            onCreate={() => {
              setContentListDetail({
                type: 'create',
                kind: contentListKind,
                returnTo: 'list',
              });
            }}
            onOpen={target => {
              setContentListDetail({
                type: 'detail',
                target,
                returnTo: 'list',
              });
            }}
            onEdit={target => {
              setContentListDetail({
                type: 'edit',
                target,
                returnTo: 'list',
                backTo: 'list',
              });
            }}
            palette={palette}
            token={session.token}
          />
        )}
      </SafeAreaView>
      {focused ? voiceCallOverlay : null}
    </SafeAreaProvider>
  );
}
