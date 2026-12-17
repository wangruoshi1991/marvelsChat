import React, { useCallback, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo, Platform, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { StationMediaAssetDTO } from '../../models/api';
import {
  type WorkspaceArtifact,
  workspaceReviewKey,
} from '../../models/agentWorkspace';
import type { AgentWorkspace } from '../../models/agentWorkspace';
import type { Language } from '../../models/language';
import type { ThemeColors } from '../../shared/theme';
import { agentWorkspaceApi } from '../../services/api/agentWorkspaceApi';
import { textFor } from '../../shared/i18n';
import { Sheet } from '../../shared/overlay/OverlayHost';
import { useReduceMotion } from '../../shared/useReduceMotion';
import { WorkspaceButton, workspaceTokens } from '../../shared/workspaceUi';
import { SiteDocumentPreview } from '../site-document';
import { useStationPhotoPreview, StationMediaPreviewScreen } from '../station';
import { WorkspaceMediaResult } from './WorkspaceMediaResult';
import { WorkspaceTextResult } from './WorkspaceTextResult';
import { workspaceDetailStyles as s } from './workspaceDetailStyles';

type MediaPreview = {
  asset: StationMediaAssetDTO;
  timestampMs: number | null;
  restoreFocus: () => void;
};
type Options = {
  token: string;
  initial: AgentWorkspace;
  workspace: AgentWorkspace | null;
  current: RefObject<AgentWorkspace | null>;
  alive: RefObject<boolean>;
  foregroundRef: RefObject<boolean>;
  foreground: boolean;
  mediaSequence: RefObject<number>;
  colors: ThemeColors;
  language: Language;
  setDecisionError: (error: string) => void;
  setReviewed: (key: string) => void;
};

export function useWorkspacePreviews({
  token,
  initial,
  workspace,
  current,
  alive,
  foregroundRef,
  foreground,
  mediaSequence,
  colors,
  language,
  setDecisionError,
  setReviewed,
}: Options) {
  const reduceMotion = useReduceMotion();
  const videoTransitionDuration =
    Platform.OS === 'android' ? (reduceMotion ? 0 : 200) : 500;
  const [sitePreview, setPreview] = useState<{
    draftId: string;
    source: string;
  } | null>(null);
  const preview = sitePreview?.draftId ?? null;
  const sitePreviewActions = useRef(new Map<string, View>());
  const [media, setMedia] = useState<MediaPreview | null>(null);
  const [didDismissFullscreen, setDidDismissFullscreen] = useState(false);
  const [videoShown, setVideoShown] = useState(false);
  const mediaRef = useRef<MediaPreview | null>(null);
  const mediaTitle = useRef<Text>(null);
  const [textRefreshKey, setTextRefreshKey] = useState(0);
  const { open: openPhoto, dismiss: dismissPhoto } = useStationPhotoPreview();
  const closeMedia = useCallback(
    (expected?: MediaPreview) => {
      if (expected && mediaRef.current !== expected) return false;
      dismissPhoto();
      mediaSequence.current += 1;
      mediaRef.current = null;
      setMedia(null);
      setDidDismissFullscreen(false);
      setVideoShown(false);
      return true;
    },
    [dismissPhoto, mediaSequence],
  );

  const openMedia = async (
    artifact: Extract<WorkspaceArtifact, { kind: 'media_selection' }>,
    index: number,
    restoreFocus: () => void,
  ) => {
    if (!alive.current || !foregroundRef.current || mediaRef.current) return;
    const selected = artifact.assets[index];
    const seq = ++mediaSequence.current;
    const revision = current.current?.revision ?? initial.revision;
    setDecisionError('');
    try {
      const asset = await agentWorkspaceApi.media(
        token,
        initial.id,
        selected.id,
      );
      if (
        alive.current &&
        foregroundRef.current &&
        seq === mediaSequence.current &&
        current.current?.revision === revision &&
        [
          current.current.result,
          ...current.current.steps.map(step => step.result),
        ].some(
          result =>
            result?.kind === 'media_selection' &&
            result.assets.some(
              item =>
                item.id === selected.id && item.version === selected.version,
            ),
        )
      ) {
        const next = {
          asset,
          timestampMs: selected.matchedFrameTimestampMs,
          restoreFocus,
        };
        if (
          asset.kind === 'image' &&
          !openPhoto({
            origin: { workspaceId: initial.id },
            initialId: asset.id,
            photos: [
              {
                id: asset.id,
                filename:
                  asset.caption ||
                  asset.originalFilename ||
                  textFor(language, '检索到的图片', 'Retrieved image'),
              },
            ],
            token,
            language,
            restoreFocus: () => {
              if (alive.current && foregroundRef.current) restoreFocus();
            },
            onRemoved: () => closeMedia(next),
            onUnavailable: () => closeUnavailableMedia(next),
          })
        )
          return;
        mediaRef.current = next;
        setMedia(next);
      }
    } catch (issue) {
      if (alive.current && seq === mediaSequence.current)
        setDecisionError(
          issue instanceof Error ? issue.message : '素材读取失败。',
        );
    }
  };
  const closeUnavailableMedia = (expected: MediaPreview) => {
    if (!closeMedia(expected)) return;
    setDecisionError(
      textFor(
        language,
        '素材已不可用，请刷新结果。',
        'Media is unavailable. Refresh the result.',
      ),
    );
  };
  const resultView = (
    artifact: WorkspaceArtifact,
    key: string,
    busy: boolean,
  ) => (
    <View key={key} style={s.result}>
      <Text style={[workspaceTokens.typography.title, { color: colors.text }]}>
        {artifact.title}
      </Text>
      {artifact.kind === 'site_draft' ? (
        <WorkspaceButton
          palette={colors}
          variant="secondary"
          label={textFor(language, '打开完整页面预览', 'Preview the full page')}
          buttonRef={button => {
            if (button) sitePreviewActions.current.set(key, button);
            else sitePreviewActions.current.delete(key);
          }}
          disabled={!foreground || busy}
          onPress={() => {
            setReviewed('');
            setPreview({ draftId: artifact.id, source: key });
          }}
        />
      ) : artifact.kind === 'text_result' ? (
        <WorkspaceTextResult
          artifact={artifact}
          token={token}
          workspaceId={initial.id}
          foreground={foreground}
          disabled={busy}
          refreshKey={textRefreshKey}
          palette={colors}
          language={language}
        />
      ) : artifact.assets.length ? (
        <WorkspaceMediaResult
          artifact={artifact}
          token={token}
          workspaceId={initial.id}
          revision={workspace?.revision ?? initial.revision}
          foreground={foreground}
          disabled={busy}
          palette={colors}
          language={language}
          onOpen={openMedia}
        />
      ) : (
        <Text style={{ color: colors.secondaryText }}>
          {textFor(language, '没有找到匹配的素材', 'No matching media found')}
        </Text>
      )}
    </View>
  );
  const approval = workspace?.approval;
  const reviewKey = workspace ? workspaceReviewKey(workspace) : '';

  const previews = (
    <>
      {sitePreview ? (
        <SiteDocumentPreview
          key={`${token}:${preview}:${reviewKey}`}
          draftId={sitePreview.draftId}
          token={token}
          active={foreground}
          palette={colors}
          language={language}
          expected={
            approval?.draftId === preview
              ? {
                  documentHash: approval.draftHash,
                  resourcesHash: approval.resourcesHash,
                }
              : undefined
          }
          onReviewed={() => {
            const latest = current.current;
            if (
              foregroundRef.current &&
              latest?.approval?.draftId === preview &&
              workspaceReviewKey(latest) === reviewKey
            )
              setReviewed(reviewKey);
          }}
          onInvalidated={() => setReviewed('')}
          onClose={() => setPreview(null)}
          onDismiss={() => {
            if (!alive.current || !foregroundRef.current) return;
            const button = sitePreviewActions.current.get(sitePreview.source);
            if (button)
              AccessibilityInfo.sendAccessibilityEvent(button, 'focus');
          }}
        />
      ) : null}
      {media?.asset.kind === 'video' && foreground ? (
        <Sheet
          id="workspace-video"
          transition="slide"
          enterDuration={videoTransitionDuration}
          exitDuration={videoTransitionDuration}
          onRequestClose={() => closeMedia(media)}
          onShow={() => {
            if (mediaRef.current !== media) return;
            // Mounting AVKit during the slide can stall the native UI thread.
            if (Platform.OS === 'ios') setVideoShown(true);
            if (mediaTitle.current)
              AccessibilityInfo.sendAccessibilityEvent(
                mediaTitle.current,
                'focus',
              );
          }}
          onDismiss={() => {
            if (alive.current && foregroundRef.current) media.restoreFocus();
          }}
        >
          <SafeAreaView
            edges={
              Platform.OS === 'ios' && !didDismissFullscreen ? [] : undefined
            }
            style={[s.screen, { backgroundColor: colors.background }]}
          >
            <StationMediaPreviewScreen
              asset={media.asset}
              token={token}
              timestampMs={media.timestampMs}
              palette={colors}
              language={language}
              mountVideo={Platform.OS !== 'ios' || videoShown}
              titleRef={mediaTitle}
              onBack={() => closeMedia(media)}
              onUnavailable={() => closeUnavailableMedia(media)}
              onFullscreenPlayerDidDismiss={
                Platform.OS === 'ios'
                  ? () => {
                      // The old native preview picked up the task insets after AVKit returned.
                      if (mediaRef.current === media)
                        setDidDismissFullscreen(true);
                    }
                  : undefined
              }
            />
          </SafeAreaView>
        </Sheet>
      ) : null}
    </>
  );

  return {
    closeMedia,
    setPreview,
    resultView,
    reviewKey,
    previews,
    refreshText: () => setTextRefreshKey(value => value + 1),
  };
}
