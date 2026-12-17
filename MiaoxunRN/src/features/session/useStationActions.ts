import { useCallback, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import {
  AvatarConfigDTO,
  StationContentDTO,
  StationComicDiaryDTO,
  StationFileAssetDTO,
  StationVisibility,
} from '../../models/api';
import { apiClient } from '../../services/apiClient';
import { PickedStationMedia } from '../../services/stationMediaPicker';
import {
  PickedStationFile,
  uploadStationFile,
} from '../../services/stationFilePicker';
import { uploadStationMediaAsset } from '../../services/stationMediaUpload';
import { emptyStationContent } from './sessionDefaults';

type CreateStationMediaAssetPayload = {
  albumId?: string | null;
  kind?: 'image' | 'video';
  originalFilename?: string;
  mimeType?: string;
  byteSize?: number | null;
  width?: number | null;
  height?: number | null;
  caption?: string;
  localMedia?: PickedStationMedia;
};

export function useStationActions({
  token,
  avatarConfig,
  setStationContent,
}: {
  token: string;
  avatarConfig: AvatarConfigDTO;
  setStationContent: Dispatch<SetStateAction<StationContentDTO>>;
}) {
  const contentRefresh = useRef(0);
  const activeToken = useRef(token);
  activeToken.current = token;
  const refreshStationContent = useCallback(
    async (signal?: AbortSignal) => {
      if (signal?.aborted) return emptyStationContent;
      const request = ++contentRefresh.current;
      if (!token) {
        return emptyStationContent;
      }
      const content = await apiClient.stationContent(token);
      if (
        !signal?.aborted &&
        activeToken.current === token &&
        request === contentRefresh.current
      )
        setStationContent(content);
      return content;
    },
    [setStationContent, token],
  );

  const applyStationMutation = useCallback(
    (value: SetStateAction<StationContentDTO>) => {
      if (activeToken.current !== token) return;
      // A read started before this confirmed mutation must not restore its older snapshot.
      contentRefresh.current += 1;
      setStationContent(value);
    },
    [setStationContent, token],
  );

  const listMiaoPointLedger = useCallback(async () => {
    if (!token) {
      throw new Error('请先登录。');
    }
    return apiClient.listMiaoPointLedger(token);
  }, [token]);

  const createStationPost = useCallback(
    async (payload: {
      clientRequestId?: string;
      body?: string;
      locationLabel?: string;
      visibility?: StationVisibility;
      agentCapabilities?: string[];
      mediaAssetIds?: string[];
    }) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      const post = await apiClient.createStationPost(token, payload);
      if (activeToken.current !== token) return post;
      applyStationMutation(current => ({
        ...current,
        posts: [post, ...current.posts.filter(item => item.id !== post.id)],
      }));
      return post;
    },
    [applyStationMutation, token],
  );

  const getStationPostSubmission = useCallback(
    async (clientRequestId: string) => {
      if (!token) throw new Error('请先登录。');
      const receipt = await apiClient.getStationPostSubmission(
        token,
        clientRequestId,
      );
      if (receipt.status === 'submitted' && activeToken.current === token)
        applyStationMutation(current => ({
          ...current,
          posts: [
            receipt.post,
            ...current.posts.filter(post => post.id !== receipt.post.id),
          ],
        }));
      return receipt;
    },
    [applyStationMutation, token],
  );

  const resolveStationPostSubmission = useCallback(
    async (clientRequestId: string) => {
      if (!token) throw new Error('请先登录。');
      const receipt = await apiClient.resolveStationPostSubmission(
        token,
        clientRequestId,
      );
      if (receipt.status === 'submitted' && activeToken.current === token)
        applyStationMutation(current => ({
          ...current,
          posts: [
            receipt.post,
            ...current.posts.filter(post => post.id !== receipt.post.id),
          ],
        }));
      return receipt;
    },
    [applyStationMutation, token],
  );

  const deleteStationPost = useCallback(
    async (postId: string) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      await apiClient.deleteStationPost(token, postId);
      applyStationMutation(current => ({
        ...current,
        posts: current.posts.filter(post => post.id !== postId),
      }));
    },
    [applyStationMutation, token],
  );

  const setStationPostInteraction = useCallback(
    async (
      postId: string,
      interactionType: 'like' | 'favorite',
      active: boolean,
    ) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      const result = await apiClient.setStationPostInteraction(
        token,
        postId,
        interactionType,
        active,
      );
      applyStationMutation(current => ({
        ...current,
        posts: current.posts.map(post =>
          post.id === postId
            ? {
                ...post,
                likeCount: result.likeCount,
                favoriteCount: result.favoriteCount,
                likedByMe: result.likedByMe,
                favoritedByMe: result.favoritedByMe,
              }
            : post,
        ),
      }));
      return result;
    },
    [applyStationMutation, token],
  );

  const createStationDiary = useCallback(
    async (payload: {
      title: string;
      body: string;
      mood?: string;
      visibility?: StationVisibility;
    }) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      const entry = await apiClient.createStationDiary(token, payload);
      applyStationMutation(current => ({
        ...current,
        diaryEntries: [entry, ...current.diaryEntries],
      }));
      return entry;
    },
    [applyStationMutation, token],
  );

  const updateStationDiary = useCallback(
    async (
      entryId: string,
      payload: Partial<{
        title: string;
        body: string;
        mood: string;
        visibility: StationVisibility;
      }>,
    ) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      const entry = await apiClient.updateStationDiary(token, entryId, payload);
      applyStationMutation(current => ({
        ...current,
        diaryEntries: current.diaryEntries.map(item =>
          item.id === entry.id ? entry : item,
        ),
      }));
      return entry;
    },
    [applyStationMutation, token],
  );

  const deleteStationDiary = useCallback(
    async (entryId: string) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      await apiClient.deleteStationDiary(token, entryId);
      applyStationMutation(current => ({
        ...current,
        diaryEntries: current.diaryEntries.filter(item => item.id !== entryId),
      }));
    },
    [applyStationMutation, token],
  );

  const createStationAlbum = useCallback(
    async (payload: {
      idempotencyKey: string;
      title: string;
      description?: string;
      visibility?: StationVisibility;
    }) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      const album = await apiClient.createStationAlbum(token, payload);
      applyStationMutation(current =>
        current.albums.some(item => item.id === album.id)
          ? current
          : { ...current, albums: [album, ...current.albums] },
      );
      return album;
    },
    [applyStationMutation, token],
  );

  const updateStationAlbum = useCallback(
    async (
      albumId: string,
      payload: Partial<{
        title: string;
        description: string;
        visibility: StationVisibility;
      }>,
    ) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      const album = await apiClient.updateStationAlbum(token, albumId, payload);
      applyStationMutation(current => ({
        ...current,
        albums: current.albums.map(item =>
          item.id === album.id ? album : item,
        ),
      }));
      return album;
    },
    [applyStationMutation, token],
  );

  const deleteStationAlbum = useCallback(
    async (albumId: string) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      await apiClient.deleteStationAlbum(token, albumId);
      applyStationMutation(current => ({
        ...current,
        albums: current.albums.filter(item => item.id !== albumId),
        mediaAssets: current.mediaAssets.filter(
          asset => asset.albumId !== albumId,
        ),
      }));
    },
    [applyStationMutation, token],
  );

  const createStationMediaAsset = useCallback(
    async (payload: CreateStationMediaAssetPayload) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      const { localMedia, ...assetPayload } = payload;
      const asset = await apiClient.createStationMediaAsset(
        token,
        assetPayload,
      );
      applyStationMutation(current => ({
        ...current,
        mediaAssets: [asset, ...current.mediaAssets],
        albums: asset.albumId
          ? current.albums.map(album =>
              album.id === asset.albumId
                ? { ...album, mediaCount: album.mediaCount + 1 }
                : album,
            )
          : current.albums,
      }));
      if (!localMedia) {
        return asset;
      }
      try {
        const uploadedAsset = await uploadStationMediaAsset({
          token,
          asset,
          media: localMedia,
        });
        applyStationMutation(current => ({
          ...current,
          mediaAssets: current.mediaAssets.map(item =>
            item.id === uploadedAsset.id ? uploadedAsset : item,
          ),
        }));
        return uploadedAsset;
      } catch (error) {
        await apiClient
          .deleteStationMediaAsset(token, asset.id)
          .catch(() => undefined);
        applyStationMutation(current => ({
          ...current,
          mediaAssets: current.mediaAssets.filter(item => item.id !== asset.id),
          albums: asset.albumId
            ? current.albums.map(album =>
                album.id === asset.albumId
                  ? {
                      ...album,
                      mediaCount: Math.max(0, album.mediaCount - 1),
                    }
                  : album,
              )
            : current.albums,
        }));
        throw error;
      }
    },
    [applyStationMutation, token],
  );

  const updateStationMediaAsset = useCallback(
    async (
      assetId: string,
      payload: Partial<{
        albumId: string | null;
        caption: string;
      }>,
    ) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      const asset = await apiClient.updateStationMediaAsset(
        token,
        assetId,
        payload,
      );
      applyStationMutation(current => ({
        ...current,
        mediaAssets: current.mediaAssets.map(item =>
          item.id === asset.id ? asset : item,
        ),
      }));
      return asset;
    },
    [applyStationMutation, token],
  );

  const deleteStationMediaAsset = useCallback(
    async (assetId: string) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      await apiClient.deleteStationMediaAsset(token, assetId);
      applyStationMutation(current => {
        const deletedAsset = current.mediaAssets.find(
          item => item.id === assetId,
        );
        const deletedAlbumId = deletedAsset?.albumId;
        return {
          ...current,
          mediaAssets: current.mediaAssets.filter(item => item.id !== assetId),
          albums: deletedAlbumId
            ? current.albums.map(album =>
                album.id === deletedAlbumId
                  ? {
                      ...album,
                      mediaCount: Math.max(0, album.mediaCount - 1),
                    }
                  : album,
              )
            : current.albums,
        };
      });
    },
    [applyStationMutation, token],
  );

  const createStationOutfit = useCallback(
    async (payload: {
      title: string;
      note?: string;
      visibility?: StationVisibility;
    }) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      const outfit = await apiClient.createStationOutfit(token, {
        ...payload,
        avatarConfig,
      });
      applyStationMutation(current => ({
        ...current,
        outfits: [outfit, ...current.outfits],
      }));
      return outfit;
    },
    [avatarConfig, applyStationMutation, token],
  );

  const createStationComicDiary = useCallback(
    async (payload: {
      prompt: string;
      diaryEntryId?: string | null;
      mediaAssetIds?: string[];
      style?: 'slice-of-life' | 'cute' | 'manga' | 'storyboard';
      frameCount?: number;
    }) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      const draft = await apiClient.createStationComicDiary(token, payload);
      applyStationMutation(current => ({
        ...current,
        comicDiaries: [draft, ...current.comicDiaries],
      }));
      return draft;
    },
    [applyStationMutation, token],
  );

  const createStationSiteDraft = useCallback(
    async (payload: { prompt: string; idempotencyKey: string }) => {
      if (!token) throw new Error('请先登录。');
      if (activeToken.current !== token)
        throw new Error('登录状态已变化，请重新提交。');
      return apiClient.createStationSiteDraft(token, payload);
    },
    [token],
  );

  const createStationFileAsset = useCallback(
    async (payload: {
      originalFilename: string;
      idempotencyKey?: string;
      mimeType?: string;
      byteSize?: number | null;
      content?: string;
      metadata?: Record<string, unknown>;
    }) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      const asset = await apiClient.createStationFileAsset(token, payload);
      applyStationMutation(current => ({
        ...current,
        fileAssets: [
          asset,
          ...current.fileAssets.filter(
            (item: StationFileAssetDTO) => item.id !== asset.id,
          ),
        ],
      }));
      return asset;
    },
    [applyStationMutation, token],
  );

  const uploadStationFileAsset = useCallback(
    async (file: PickedStationFile) => {
      if (!token) throw new Error('请先登录。');
      const asset = await uploadStationFile(token, file);
      applyStationMutation(current => ({
        ...current,
        fileAssets: [
          asset,
          ...current.fileAssets.filter(item => item.id !== asset.id),
        ],
      }));
      return asset;
    },
    [token, applyStationMutation],
  );
  const stationFileAsset = useCallback(
    async (id: string) => {
      if (!token) throw new Error('请先登录。');
      return apiClient.stationFileAsset(token, id);
    },
    [token],
  );
  const deleteStationFileAsset = useCallback(
    async (id: string) => {
      if (!token) throw new Error('请先登录。');
      await apiClient.deleteStationFileAsset(token, id);
      applyStationMutation(current => ({
        ...current,
        fileAssets: current.fileAssets.filter(item => item.id !== id),
      }));
    },
    [token, applyStationMutation],
  );

  const deleteStationComicDiary = useCallback(
    async (comicDiaryId: string) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      await apiClient.deleteStationComicDiary(token, comicDiaryId);
      applyStationMutation(current => ({
        ...current,
        comicDiaries: current.comicDiaries.filter(
          (item: StationComicDiaryDTO) => item.id !== comicDiaryId,
        ),
      }));
    },
    [applyStationMutation, token],
  );

  const resolveLocation = useCallback(
    async (coordinates: { latitude: number; longitude: number }) => {
      if (!token) {
        throw new Error('请先登录。');
      }
      return apiClient.resolveLocation(token, coordinates);
    },
    [token],
  );

  return {
    refreshStationContent,
    listMiaoPointLedger,
    createStationPost,
    getStationPostSubmission,
    resolveStationPostSubmission,
    deleteStationPost,
    setStationPostInteraction,
    createStationDiary,
    updateStationDiary,
    deleteStationDiary,
    createStationAlbum,
    updateStationAlbum,
    deleteStationAlbum,
    createStationMediaAsset,
    updateStationMediaAsset,
    deleteStationMediaAsset,
    createStationOutfit,
    createStationSiteDraft,
    createStationFileAsset,
    uploadStationFileAsset,
    stationFileAsset,
    deleteStationFileAsset,
    createStationComicDiary,
    deleteStationComicDiary,
    resolveLocation,
  };
}
