import React, {
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { request } from '../../services/api/http';
import { stationContentApi } from '../../services/api/stationContentApi';
import { ThemeColors } from '../../shared/theme';
import { textFor } from '../../shared/i18n';
import { Sheet } from '../../shared/overlay/OverlayHost';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { Language } from '../session/sessionTypes';
import { RetrievalResultCard } from '../media-retrieval/RetrievalResultCard';
import { MediaRetrievalSearchResult } from '../media-retrieval/mediaRetrievalTypes';
import { assertRetrievalResults } from '../media-retrieval/mediaRetrievalContract';
import { useStationPhotoPreview } from '../station/StationPhotoPreview';
import { StationMediaPreviewScreen } from '../station/StationMediaPreviewScreen';
import type { AIContextReference } from '../../models/aiTask';
import { Action } from './ContentPreviewMessageCard';
import { ChatPageVisibility } from './ChatPageSurface';

type ResultPreview = {
  result: MediaRetrievalSearchResult;
  generation: number;
  restoreFocus?: () => void;
};

export function AlbumAssistantResults({
  token,
  threadId,
  messageId,
  palette,
  language,
  previewActive = true,
  onSelectPhoto,
}: {
  token: string;
  threadId: string;
  messageId: string;
  palette: ThemeColors;
  language: Language;
  previewActive?: boolean;
  onSelectPhoto?: (reference: AIContextReference) => void;
}) {
  const [results, setResults] = useState<MediaRetrievalSearchResult[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const scope = useMemo(
    () => ({ token, threadId, messageId, previewActive }),
    [token, threadId, messageId, previewActive],
  );
  const isCurrentScope = useCurrentScope(scope);
  const photoScope = useMemo(
    () => ({ token, threadId, messageId, attempt }),
    [token, threadId, messageId, attempt],
  );
  const isCurrentPhotoScope = useCurrentScope(photoScope);
  const { open: openPhoto, dismiss: dismissPhoto } =
    useStationPhotoPreview(photoScope);
  const generation = useRef(0);
  const selectingRef = useRef(false);
  const [selecting, setSelecting] = useState(false);
  const [selectionError, setSelectionError] = useState('');
  const selectPhoto = useRef(onSelectPhoto);
  selectPhoto.current = onSelectPhoto;
  const [preview, setPreview] = useState<ResultPreview | null>(null);
  const currentPreview =
    previewActive && preview?.generation === generation.current
      ? preview
      : null;
  const videoPreview =
    currentPreview?.result.kind === 'video' ? currentPreview : null;
  const videoVisible = Boolean(videoPreview);
  const videoTitle = useRef<Text>(null);
  const reportVisibility = useContext(ChatPageVisibility);
  useLayoutEffect(() => {
    if (!videoVisible || !reportVisibility) return;
    reportVisibility(1);
    return () => reportVisibility(-1);
  }, [reportVisibility, videoVisible]);
  useLayoutEffect(() => {
    if (previewActive) return;
    generation.current += 1;
    selectingRef.current = false;
    setSelecting(false);
    setPreview(null);
  }, [previewActive]);
  const closePreview = (shown: ResultPreview) => {
    if (!isCurrentScope() || generation.current !== shown.generation)
      return false;
    generation.current += 1;
    setPreview(null);
    return true;
  };
  const removeUnavailable = (shown: ResultPreview, assetId: string) => {
    if (!closePreview(shown)) return;
    setResults(current =>
      current.filter(result => result.mediaAssetId !== assetId),
    );
  };
  useLayoutEffect(() => {
    let active = true;
    generation.current += 1;
    selectingRef.current = false;
    setSelecting(false);
    setSelectionError('');
    setPreview(null);
    setLoading(true);
    setError('');
    setResults([]);
    request<unknown>(
      `/api/threads/${threadId}/messages/${messageId}/media-results`,
      { token },
    )
      .then(data => {
        assertRetrievalResults(data);
        if (active) setResults(data);
      })
      .catch(issue => {
        if (active)
          setError(issue instanceof Error ? issue.message : '素材加载失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      generation.current += 1;
    };
  }, [attempt, messageId, threadId, token]);
  const choosePhoto = async (result: MediaRetrievalSearchResult) => {
    if (
      !selectPhoto.current ||
      !previewActive ||
      !isCurrentScope() ||
      selectingRef.current ||
      result.kind !== 'image'
    )
      return;
    const selectionGeneration = ++generation.current;
    selectingRef.current = true;
    setSelecting(true);
    setSelectionError('');
    const isCurrent = () =>
      isCurrentScope() && generation.current === selectionGeneration;
    try {
      const asset = await stationContentApi.stationMediaAsset(
        token,
        result.mediaAssetId,
      );
      if (!isCurrent()) return;
      if (
        asset.id !== result.mediaAssetId ||
        asset.kind !== 'image' ||
        asset.status !== 'uploaded'
      )
        throw new Error('Selection no longer available');
      selectPhoto.current?.({
        kind: 'station-photo',
        id: result.mediaAssetId,
        title:
          result.summary.trim() ||
          textFor(language, '所选照片', 'Selected photo'),
      });
    } catch {
      if (isCurrent())
        setSelectionError(
          textFor(
            language,
            '照片已不可用，请重新查找。',
            'The photo is unavailable. Search for it again.',
          ),
        );
    } finally {
      if (isCurrent()) {
        selectingRef.current = false;
        setSelecting(false);
      }
    }
  };
  return (
    <View style={local.results}>
      {loading ? (
        <Text style={{ color: palette.secondaryText }}>
          {textFor(language, '正在读取素材…', 'Loading media…')}
        </Text>
      ) : null}
      {error ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setAttempt(value => value + 1)}
        >
          <Text style={{ color: palette.secondaryText }}>
            {error} · {textFor(language, '重试', 'Retry')}
          </Text>
        </Pressable>
      ) : !loading && !results.length ? (
        <Text style={{ color: palette.secondaryText }}>
          {textFor(
            language,
            '这些素材已不可用，请重新查找。',
            'These items are no longer available. Search again.',
          )}
        </Text>
      ) : null}
      {selectionError && onSelectPhoto ? (
        <Text accessibilityRole="alert" style={{ color: palette.rose }}>
          {selectionError}
        </Text>
      ) : null}
      {results.map(result => (
        <View key={result.mediaAssetId} style={local.result}>
          <RetrievalResultCard
            result={result}
            token={token}
            palette={palette}
            language={language}
            disabled={false}
            inline
            onPress={restoreFocus => {
              if (!previewActive || !isCurrentScope() || selectingRef.current)
                return;
              const currentGeneration = ++generation.current;
              const isCurrent = () =>
                isCurrentScope() && generation.current === currentGeneration;
              setPreview(null);
              setError('');
              stationContentApi
                .stationMediaAsset(token, result.mediaAssetId)
                .then(asset => {
                  if (!isCurrent()) return;
                  if (
                    asset.id !== result.mediaAssetId ||
                    asset.kind !== result.kind ||
                    asset.status !== 'uploaded'
                  )
                    throw new Error('素材已更新，请重新查找');
                  if (result.kind === 'image') {
                    openPhoto({
                      origin: { threadId },
                      initialId: result.mediaAssetId,
                      photos: results
                        .filter(item => item.kind === 'image')
                        .map(item => ({
                          id: item.mediaAssetId,
                          filename:
                            item.summary ||
                            textFor(
                              language,
                              '检索到的图片',
                              'Retrieved image',
                            ),
                        })),
                      token,
                      language,
                      restoreFocus,
                      onUnavailable: assetId => {
                        if (!isCurrentPhotoScope()) return;
                        dismissPhoto();
                        setResults(current =>
                          current.filter(item => item.mediaAssetId !== assetId),
                        );
                      },
                    });
                    return;
                  }
                  Keyboard.dismiss();
                  setPreview({
                    result,
                    generation: currentGeneration,
                    restoreFocus,
                  });
                })
                .catch(issue => {
                  if (!isCurrent()) return;
                  setError(
                    issue instanceof Error ? issue.message : '素材加载失败',
                  );
                });
            }}
          />
          {onSelectPhoto && result.kind === 'image' ? (
            <Action
              testID={`album-use-result-${result.mediaAssetId}`}
              label={textFor(language, '使用这张照片', 'Use this photo')}
              palette={palette}
              disabled={selecting}
              onPress={() => {
                choosePhoto(result);
              }}
            />
          ) : null}
        </View>
      ))}
      {videoPreview ? (
        <Sheet
          needsViewController
          enterDuration={0}
          exitDuration={0}
          onRequestClose={() => closePreview(videoPreview)}
          onShow={() => {
            if (videoTitle.current)
              AccessibilityInfo.sendAccessibilityEvent(
                videoTitle.current,
                'focus',
              );
          }}
          onDismiss={() => {
            if (isCurrentScope()) videoPreview.restoreFocus?.();
          }}
        >
          <SafeAreaView style={local.preview} edges={['top', 'bottom']}>
            <StationMediaPreviewScreen
              key={videoPreview.generation}
              asset={{
                id: videoPreview.result.mediaAssetId,
                kind: 'video',
                status: 'uploaded',
              }}
              timestampMs={videoPreview.result.matchedFrameTimestampMs}
              token={token}
              palette={palette}
              language={language}
              titleRef={videoTitle}
              onBack={() => closePreview(videoPreview)}
              onUnavailable={assetId =>
                removeUnavailable(videoPreview, assetId)
              }
            />
          </SafeAreaView>
        </Sheet>
      ) : null}
    </View>
  );
}

const local = StyleSheet.create({
  results: { gap: 8, marginTop: 8 },
  result: { alignSelf: 'stretch', gap: 5 },
  // Match the opaque RN Modal behind the top and bottom safe areas.
  preview: { flex: 1, backgroundColor: 'white' },
});
