import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { NavigatorState } from './useNavigationState';
import { textFor } from '../../shared/i18n';
import type {
  ComposerPreparationResult,
  ComposerToolTarget,
} from '../../features/messages/MessagesScreen';
import type { ComposerTool } from '../../features/messages/ChatComposer';
import {
  pickStationPhotoFromLibrary,
  releaseChatCameraPhoto,
  takeChatPhoto,
} from '../../services/stationMediaPicker';
import {
  pickStationFile,
  releaseStationFile,
} from '../../services/stationFilePicker';
import { getCurrentLocation } from '../../services/location';

export function useComposerTool(
  shell: NavigatorState['shell'],
  workspaceChatScope: string,
  workspaceChatScopeRef: RefObject<string>,
) {
  const { session, showToast, workspaceOwnerRef } = shell;
  const {
    threads,
    language,
    createStationMediaAsset,
    uploadStationFileAsset,
    resolveLocation,
  } = session;
  const composerPickerEpoch = useRef(0);
  useEffect(
    () => () => {
      composerPickerEpoch.current += 1;
    },
    [workspaceChatScope],
  );

  // Composer attachments must travel through the same authenticated station
  // APIs as the second-floor flows. Returning a reference only after the
  // upload is confirmed prevents a picker result from being mistaken for a
  // server-backed AI context item.
  return useCallback(
    async (
      tool: ComposerTool,
      target: ComposerToolTarget,
    ): Promise<ComposerPreparationResult> => {
      if (
        target.kind !== 'agent' ||
        !target.threadId.trim() ||
        !target.agentId?.trim() ||
        !threads.some(
          thread =>
            thread.id === target.threadId &&
            thread.kind === 'agent' &&
            thread.agentId === target.agentId,
        )
      ) {
        throw new Error('素材上传目标无效，请重新打开会话后重试。');
      }
      const owner = workspaceOwnerRef.current;
      const scope = workspaceChatScopeRef.current;
      const epoch = ++composerPickerEpoch.current;
      const current = () =>
        workspaceOwnerRef.current === owner &&
        workspaceChatScopeRef.current === scope &&
        composerPickerEpoch.current === epoch;
      if (tool === '相册' || tool === '拍摄') {
        const media =
          tool === '拍摄'
            ? await takeChatPhoto(language, false)
            : await pickStationPhotoFromLibrary();
        if (!media) return null;
        try {
          if (!current()) return null;
          const asset = await createStationMediaAsset({
            kind: media.kind,
            originalFilename: media.originalFilename,
            mimeType: media.mimeType,
            byteSize: media.byteSize,
            width: media.width,
            height: media.height,
            localMedia: media,
          });
          if (!current()) return null;
          return {
            kind: 'station-photo',
            id: asset.id,
            title: asset.originalFilename,
          };
        } finally {
          if (media.chatCameraKey) {
            await releaseChatCameraPhoto(media.chatCameraKey).catch(() => {
              if (current()) {
                showToast(
                  textFor(
                    language,
                    '暂时无法清理拍摄的临时照片。',
                    'Unable to clear the temporary capture.',
                  ),
                );
              }
            });
          }
        }
      }

      if (tool === '文件') {
        const file = await pickStationFile();
        if (!file) return null;
        try {
          if (!current()) return null;
          const asset = await uploadStationFileAsset(file);
          if (!current()) return null;
          if (!asset.reference) {
            throw new Error('文件解析结果缺少引用，请稍后重试。');
          }
          return asset.reference;
        } finally {
          await releaseStationFile(file);
        }
      }

      if (tool === '位置') {
        const coordinates = await getCurrentLocation();
        if (!current()) return null;
        const location = await resolveLocation(coordinates);
        if (!current()) return null;
        const detail = [location.displayName, location.activityArea]
          .filter(Boolean)
          .join(' · ');
        return {
          draftText: detail
            ? `位置：${detail}`
            : `位置：${coordinates.latitude.toFixed(
                5,
              )}, ${coordinates.longitude.toFixed(5)}`,
        };
      }

      throw new Error(
        textFor(
          language,
          `“${tool}”暂未接通后端能力。`,
          `“${tool}” is not connected to a backend capability yet.`,
        ),
      );
    },
    [
      threads,
      language,
      createStationMediaAsset,
      uploadStationFileAsset,
      resolveLocation,
      showToast,
      workspaceOwnerRef,
      workspaceChatScopeRef,
    ],
  );
}
