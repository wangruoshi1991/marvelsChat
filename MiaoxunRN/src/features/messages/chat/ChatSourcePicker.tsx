import type { AIContextReference } from '../../../models/aiTask';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, Text } from 'react-native';

import type { ContentPreview } from '../../../models/chatContentPreview';
import { useChatContentPreviews } from '../useChatContentPreviews';
import { AlbumScopePickerSheet } from '../AlbumScopePickerSheet';
import { AlbumPhotoPickerSheet } from '../AlbumPhotoPickerSheet';
import { ChatFullScreenSheet } from '../ChatFullScreenSheet';
import { albumChangeReferenceTitle } from '../../../models/albumChangePreview';
import { ComicDetailScreen } from '../ComicDetailScreen';
import { MyComicsScreen } from '../MyComicsScreen';
import { ComicSourcePickerSheet } from '../ComicSourcePickerSheet';
import { textFor } from '../../../shared/i18n';
import type { ChatComposerHandle } from '../ChatComposer';
import { StationMediaPreviewScreen } from '../../station';
import { saveComicImageToLibrary } from '../../../services/comicMediaLibrary';

import type { ChatScreenProps } from './chatScreenTypes';
import type { ChatAttachments } from './useChatAttachments';
import type { ChatDraftContext } from './useChatDraftReferences';

type ComicPanel = { scope: string; restoreFocus?: () => void } & (
  | { kind: 'history' | 'sources' }
  | {
      kind: 'detail';
      comicId?: string;
      preview?: ContentPreview;
      fromHistory?: boolean;
    }
);

type SourceOptions = {
  screen: Pick<
    ChatScreenProps,
    'token' | 'language' | 'currentUserId' | 'thread' | 'onActionError'
  >;
  attachments: ChatAttachments;
  draftContext: ChatDraftContext;
  isComic: boolean;
  canRequestAlbumChanges: boolean;
  receiptActive: boolean;
  routeFocused: boolean;
  visibleMessages: string[];
  submitting: React.RefObject<boolean>;
  isChatInteractionBlocked: boolean;
  prepareLayoutChange: () => void;
};

export function useChatSourcePicker({
  screen,
  attachments,
  draftContext,
  isComic,
  canRequestAlbumChanges,
  receiptActive,
  routeFocused,
  visibleMessages,
  submitting,
  isChatInteractionBlocked,
  prepareLayoutChange,
}: SourceOptions) {
  const { token, language, currentUserId, thread, onActionError } = screen;
  const { chatScope, chatScopeRef, chatScopeActive } = attachments.scope;
  const { mediaPicker } = attachments.picker;
  const {
    setContextRefs,
    contextRefsRef,
    setAssistSource,
    workspaceContext,
    setContextResetNotice,
    clarification,
    handledClarification,
    draftEdited,
    continuingClarification,
    contextReset,
    contextGeneration,
  } = draftContext;
  const [requestedComicPanel, setRequestedComicPanel] = useState<ComicPanel>();

  const comicPanel =
    routeFocused && isComic && token && requestedComicPanel?.scope === chatScope
      ? requestedComicPanel
      : undefined;
  const comicPanelRef = useRef(comicPanel);
  comicPanelRef.current = comicPanel;
  const comicTitle = useRef<Text>(null);

  const setComicPanel = (next?: ComicPanel) => {
    comicPanelRef.current = next;
    setRequestedComicPanel(next);
  };
  const openComicPanel = (next: ComicPanel) => {
    if (
      !routeFocused ||
      !isComic ||
      !token ||
      chatScopeRef.current !== next.scope
    )
      return;
    Keyboard.dismiss();
    setComicPanel(next);
  };
  const closeComicPanel = () => {
    if (!comicPanel || comicPanelRef.current !== comicPanel) return;
    setComicPanel(
      comicPanel.kind === 'detail' && comicPanel.fromHistory
        ? {
            scope: comicPanel.scope,
            kind: 'history',
            restoreFocus: comicPanel.restoreFocus,
          }
        : undefined,
    );
  };
  useLayoutEffect(() => {
    if (requestedComicPanel && !comicPanel) setRequestedComicPanel(undefined);
  }, [comicPanel, requestedComicPanel]);
  useEffect(() => {
    if (!comicPanel || !receiptActive) return;
    const frame = requestAnimationFrame(() => {
      if (comicPanelRef.current === comicPanel && comicTitle.current)
        AccessibilityInfo.sendAccessibilityEvent(comicTitle.current, 'focus');
    });
    return () => cancelAnimationFrame(frame);
  }, [comicPanel, receiptActive]);
  const [albumPicker, setAlbumPicker] = useState<{
    scope: string;
    kind: 'station-album' | 'station-photo';
  }>();
  const albumPickerOpen =
    routeFocused && canRequestAlbumChanges && albumPicker?.scope === chatScope;
  const albumPickerRef = useRef(albumPicker);
  const albumPickerTitle = useRef<Text>(null);
  albumPickerRef.current = albumPicker;
  const closeAlbumOperationPicker = () => {
    albumPickerRef.current = undefined;
    setAlbumPicker(undefined);
  };
  const closeCurrentAlbumPicker = () => {
    if (albumPickerRef.current === albumPicker) closeAlbumOperationPicker();
  };
  useLayoutEffect(() => {
    if (albumPickerOpen || !albumPickerRef.current) return;
    albumPickerRef.current = undefined;
    setAlbumPicker(undefined);
  }, [albumPicker, albumPickerOpen]);

  const previews = useChatContentPreviews({
    token: token || '',
    userId: currentUserId,
    threadId: thread.id,
    agentId: thread.agentId,
    messages: thread.messages,
    visibleMessageIds: visibleMessages,
    active: isComic && !comicPanel,
  });

  const canSelectAlbumOperationSource = () => {
    if (
      !canRequestAlbumChanges ||
      !receiptActive ||
      !chatScopeActive.current ||
      chatScopeRef.current !== chatScope ||
      submitting.current ||
      mediaPicker.current?.scope === chatScope ||
      isChatInteractionBlocked
    )
      return false;
    if (
      workspaceContext ||
      contextRefsRef.current.some(
        ref => ref.kind !== 'station-album' && ref.kind !== 'station-photo',
      )
    ) {
      onActionError(
        textFor(
          language,
          '请先移除其他引用，再选择小站相册或照片。',
          'Remove other references before choosing a Station album or photo.',
        ),
      );
      return false;
    }
    return true;
  };
  const selectAlbumOperationSource = (reference: AIContextReference) => {
    if (!canSelectAlbumOperationSource()) return;
    const previous = contextRefsRef.current;
    const matching = previous.find(
      item => item.kind === reference.kind && item.id === reference.id,
    );
    const remaining = previous.filter(item => item.kind !== reference.kind);
    if (
      continuingClarification.current &&
      previous.some(item => item.kind === reference.kind) &&
      !matching
    ) {
      continuingClarification.current = false;
      contextReset.current = true;
      contextGeneration.current += 1;
      handledClarification.current = clarification?.messageId || null;
      setAssistSource(undefined);
      setContextResetNotice(true);
    }
    draftEdited.current = true;
    contextRefsRef.current = [
      ...remaining,
      {
        ...reference,
        ...(reference.title
          ? { title: albumChangeReferenceTitle(reference.title) }
          : {}),
        ...(matching?.version ? { version: matching.version } : {}),
      },
    ];
    prepareLayoutChange();
    setContextRefs(contextRefsRef.current);
    closeAlbumOperationPicker();
  };
  const openAlbumOperationPicker = (
    kind: 'station-album' | 'station-photo',
  ) => {
    if (!routeFocused || !canSelectAlbumOperationSource()) return;
    Keyboard.dismiss();
    setAlbumPicker({ scope: chatScope, kind });
  };

  useEffect(() => {
    setRequestedComicPanel(undefined);
  }, [token, currentUserId, thread.id]);
  const openComicPreview = (
    preview: ContentPreview,
    restoreFocus?: () => void,
  ) => {
    openComicPanel({
      scope: chatScope,
      kind: 'detail',
      restoreFocus,
      preview,
      ...(preview.kind === 'comic' && preview.result
        ? { comicId: preview.result.comicDiaryId }
        : {}),
    });
  };
  return {
    comicPanel,
    comicPanelRef,
    comicTitle,
    setComicPanel,
    openComicPanel,
    closeComicPanel,
    openComicPreview,
    albumPicker,
    albumPickerOpen,
    albumPickerRef,
    albumPickerTitle,
    closeCurrentAlbumPicker,
    selectAlbumOperationSource,
    openAlbumOperationPicker,
    previews,
  };
}

type SourceSheetsProps = {
  screen: Pick<
    ChatScreenProps,
    | 'token'
    | 'language'
    | 'currentUserId'
    | 'onActionError'
    | 'onPublishComic'
    | 'albums'
    | 'mediaAssets'
  >;
  attachments: ChatAttachments;
  draftContext: ChatDraftContext;
  sources: ReturnType<typeof useChatSourcePicker>;
  composerHandle: React.RefObject<ChatComposerHandle | null>;
  messagePalette: ChatScreenProps['palette'];
};

export function ChatSourceSheets({
  screen,
  attachments,
  draftContext,
  sources,
  composerHandle,
  messagePalette,
}: SourceSheetsProps) {
  const {
    token,
    language,
    currentUserId,
    onActionError,
    onPublishComic,
    albums = [],
    mediaAssets = [],
  } = screen;
  const { chatScope, chatScopeRef, chatScopeActive } = attachments.scope;
  const {
    isCurrentReferenceScope,
    referencePreview,
    referencePreviewTitle,
    hasCurrentReferencePreview,
    closeReferencePreview,
  } = attachments.preview;
  const {
    comicPanel,
    comicPanelRef,
    comicTitle,
    setComicPanel,
    closeComicPanel,
    albumPicker,
    albumPickerOpen,
    albumPickerRef,
    albumPickerTitle,
    closeCurrentAlbumPicker,
    selectAlbumOperationSource,
  } = sources;
  const { contextRefs, setContextRefs } = draftContext;
  return (
    <>
      {albumPickerOpen && albumPicker && token ? (
        <ChatFullScreenSheet
          id="chat-album-operation"
          backgroundColor={messagePalette.background}
          onRequestClose={closeCurrentAlbumPicker}
          onShow={() => {
            if (albumPickerTitle.current)
              AccessibilityInfo.sendAccessibilityEvent(
                albumPickerTitle.current,
                'focus',
              );
          }}
          onDismiss={() => {
            if (chatScopeActive.current && chatScopeRef.current === chatScope)
              composerHandle.current?.focusToolsTrigger();
          }}
        >
          {albumPicker.kind === 'station-album' ? (
            <AlbumScopePickerSheet
              key={chatScope}
              titleRef={albumPickerTitle}
              token={token}
              userId={currentUserId}
              currentAlbumId={
                contextRefs.find(ref => ref.kind === 'station-album')?.id
              }
              palette={messagePalette}
              language={language}
              withPhoto={contextRefs.some(ref => ref.kind === 'station-photo')}
              onClose={closeCurrentAlbumPicker}
              onSelect={album => {
                if (
                  albumPickerRef.current !== albumPicker ||
                  album.userId !== currentUserId
                )
                  return;
                selectAlbumOperationSource({
                  kind: 'station-album',
                  id: album.id,
                  title: album.title,
                });
              }}
            />
          ) : (
            <AlbumPhotoPickerSheet
              key={chatScope}
              titleRef={albumPickerTitle}
              token={token}
              userId={currentUserId}
              currentPhotoId={
                contextRefs.find(ref => ref.kind === 'station-photo')?.id
              }
              palette={messagePalette}
              language={language}
              onClose={closeCurrentAlbumPicker}
              onSelect={photo => {
                if (
                  albumPickerRef.current !== albumPicker ||
                  photo.userId !== currentUserId
                )
                  return;
                selectAlbumOperationSource({
                  kind: 'station-photo',
                  id: photo.id,
                  title:
                    photo.originalFilename ||
                    textFor(language, '所选照片', 'Selected photo'),
                });
              }}
            />
          )}
        </ChatFullScreenSheet>
      ) : null}
      {comicPanel && token ? (
        <ChatFullScreenSheet
          id="chat-comic-workspace"
          backgroundColor={messagePalette.background}
          onRequestClose={closeComicPanel}
          onDismiss={comicPanel.restoreFocus}
        >
          {comicPanel.kind === 'detail' ? (
            <ComicDetailScreen
              key={`${chatScope}:${
                comicPanel.comicId || comicPanel.preview?.id
              }`}
              token={token}
              titleRef={comicTitle}
              comicId={comicPanel.comicId}
              preview={comicPanel.preview}
              palette={messagePalette}
              language={language}
              onBack={closeComicPanel}
              onPublish={draftToPublish => {
                if (comicPanelRef.current !== comicPanel) return;
                setComicPanel(undefined);
                onPublishComic?.(draftToPublish);
              }}
              onSave={async (_frameIndex, mediaAssetId) => {
                if (comicPanelRef.current !== comicPanel) return;
                await saveComicImageToLibrary({ token, mediaAssetId });
              }}
            />
          ) : comicPanel.kind === 'history' ? (
            <MyComicsScreen
              key={chatScope}
              token={token}
              titleRef={comicTitle}
              palette={messagePalette}
              language={language}
              onBack={closeComicPanel}
              onOpen={comicId => {
                if (comicPanelRef.current !== comicPanel) return;
                setComicPanel({
                  scope: chatScope,
                  kind: 'detail',
                  comicId,
                  fromHistory: true,
                  restoreFocus: comicPanel.restoreFocus,
                });
              }}
            />
          ) : (
            <ComicSourcePickerSheet
              key={chatScope}
              token={token}
              titleRef={comicTitle}
              albums={albums}
              mediaAssets={mediaAssets}
              references={contextRefs}
              palette={messagePalette}
              language={language}
              onClose={closeComicPanel}
              onSelect={references => {
                if (comicPanelRef.current !== comicPanel) return;
                setContextRefs(references);
                setComicPanel(undefined);
              }}
            />
          )}
        </ChatFullScreenSheet>
      ) : null}
      {referencePreview && token ? (
        <ChatFullScreenSheet
          id="chat-reference-preview"
          backgroundColor={messagePalette.background}
          onRequestClose={closeReferencePreview}
          onShow={() => {
            if (hasCurrentReferencePreview() && referencePreviewTitle.current)
              AccessibilityInfo.sendAccessibilityEvent(
                referencePreviewTitle.current,
                'focus',
              );
          }}
          onDismiss={() => {
            if (isCurrentReferenceScope()) referencePreview.restoreFocus?.();
          }}
        >
          <StationMediaPreviewScreen
            asset={referencePreview.asset}
            token={token}
            timestampMs={null}
            palette={messagePalette}
            language={language}
            titleRef={referencePreviewTitle}
            onBack={closeReferencePreview}
            onUnavailable={() => {
              if (closeReferencePreview())
                onActionError(
                  textFor(
                    language,
                    '这张素材已不可用，请重新选择。',
                    'This media is unavailable. Choose it again.',
                  ),
                );
            }}
            onActionMessage={message => {
              if (hasCurrentReferencePreview()) onActionError(message);
            }}
          />
        </ChatFullScreenSheet>
      ) : null}
    </>
  );
}
