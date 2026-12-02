import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { request } from '../../services/api/http';
import { stationContentApi } from '../../services/api/stationContentApi';
import { Palette } from '../../shared/theme';
import { textFor } from '../../shared/i18n';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { Language } from '../session/sessionTypes';
import { RetrievalResultCard } from '../media-retrieval/RetrievalResultCard';
import { MediaRetrievalSearchResult } from '../media-retrieval/mediaRetrievalTypes';
import { assertRetrievalResults } from '../media-retrieval/mediaRetrievalContract';
import { StationPhotoViewer } from '../station/StationPhotoViewer';
import { StationMediaPreviewScreen } from '../station/StationMediaPreviewScreen';
import type { AIContextReference } from '../../models/aiTask';
import { Action } from './ContentPreviewMessageCard';

export function AlbumAssistantResults({
  token,
  threadId,
  messageId,
  palette,
  language,
  onSelectPhoto,
}: {
  token: string;
  threadId: string;
  messageId: string;
  palette: Palette;
  language: Language;
  onSelectPhoto?: (reference: AIContextReference) => void;
}) {
  const [results, setResults] = useState<MediaRetrievalSearchResult[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const scope = useMemo(
    () => ({ token, threadId, messageId }),
    [token, threadId, messageId],
  );
  const isCurrentScope = useCurrentScope(scope);
  const generation = useRef(0);
  const selectingRef = useRef(false);
  const [selecting, setSelecting] = useState(false);
  const [selectionError, setSelectionError] = useState('');
  const selectPhoto = useRef(onSelectPhoto);
  selectPhoto.current = onSelectPhoto;
  const [preview, setPreview] = useState<{
    result: MediaRetrievalSearchResult;
    generation: number;
  } | null>(null);
  const closePreview = () => {
    if (!isCurrentScope()) return;
    generation.current += 1;
    setPreview(null);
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
      !isCurrentScope() ||
      selectingRef.current ||
      result.kind !== 'image'
    )
      return;
    const selectionGeneration = generation.current;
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
            onPress={() => {
              if (!isCurrentScope() || selectingRef.current) return;
              const currentGeneration = ++generation.current;
              setPreview(null);
              setError('');
              stationContentApi
                .stationMediaAsset(token, result.mediaAssetId)
                .then(asset => {
                  if (generation.current !== currentGeneration) return;
                  if (asset.kind !== result.kind || asset.status !== 'uploaded')
                    throw new Error('素材已更新，请重新查找');
                  setPreview({ result, generation: currentGeneration });
                })
                .catch(issue => {
                  if (generation.current !== currentGeneration) return;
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
      {preview?.result.kind === 'image' ? (
        <StationPhotoViewer
          key={preview.generation}
          initialId={preview.result.mediaAssetId}
          photos={results
            .filter(result => result.kind === 'image')
            .map(result => ({
              id: result.mediaAssetId,
              filename:
                result.summary ||
                textFor(language, '检索到的图片', 'Retrieved image'),
            }))}
          token={token}
          language={language}
          onClose={closePreview}
          onUnavailable={assetId => {
            if (generation.current !== preview.generation) return;
            closePreview();
            setResults(current =>
              current.filter(result => result.mediaAssetId !== assetId),
            );
          }}
        />
      ) : null}
      <Modal
        visible={preview?.result.kind === 'video'}
        presentationStyle="fullScreen"
        onRequestClose={closePreview}
      >
        {preview?.result.kind === 'video' ? (
          <SafeAreaProvider>
            <SafeAreaView style={local.preview} edges={['top', 'bottom']}>
              <StationMediaPreviewScreen
                asset={{
                  id: preview.result.mediaAssetId,
                  kind: preview.result.kind,
                  status: 'uploaded',
                }}
                timestampMs={preview.result.matchedFrameTimestampMs}
                token={token}
                palette={palette}
                language={language}
                onBack={closePreview}
                onUnavailable={assetId => {
                  if (generation.current !== preview.generation) return;
                  closePreview();
                  setResults(current =>
                    current.filter(result => result.mediaAssetId !== assetId),
                  );
                }}
              />
            </SafeAreaView>
          </SafeAreaProvider>
        ) : null}
      </Modal>
    </View>
  );
}

const local = StyleSheet.create({
  results: { gap: 8, marginTop: 8 },
  result: { alignSelf: 'stretch', gap: 5 },
  preview: { flex: 1 },
});
