import { useCallback } from 'react';
import type { AIContextReference } from '../../models/aiTask';
import { agentWorkspaceApi } from '../../services/api/agentWorkspaceApi';
import type { AIAssistObjectReference } from '../assist';

export function useNavigatorWorkspace(token: string) {
  return useCallback(
    (object: AIAssistObjectReference, references: AIContextReference[]) => {
      const selected = object.scene?.workspace;
      if (!token || !selected)
        throw new Error('任务关联无效，请重新打开原任务。');
      if (references.length)
        throw new Error('任务讨论不能同时带入其他素材，请移除引用后重试。');
      return agentWorkspaceApi.get(token, selected.id).then(latest => ({
        latest,
        stale:
          latest.revision !== selected.revision ||
          latest.currentRound !== selected.currentRound,
      }));
    },
    [token],
  );
}
