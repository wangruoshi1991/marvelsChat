import type { AITaskDTO } from '../../models/aiTask';
import { persistentAssistReference } from '../../features/ai/assistContext';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useDraftStore } from '../draftStore';
import { AIAssistObjectReference } from '../../features/assist/aiAssistTypes';
import { AgentWorkspace } from '../../models/agentWorkspace';
import { WorkspaceContinuationDraft } from '../../models/workspaceContext';
import { type AIRequestComposerHandle } from '../../features/ai/AIRequestComposer';

import type { useRootTabs } from './useRootTabs';

export function useTaskState(shell: ReturnType<typeof useRootTabs>) {
  const { workspaceOwner, session } = shell;

  const [
    {
      accessDrafts,
      requestDraftState,
      requestContext,
      butlerDraft,
      butlerDraftOwner,
      butlerSource,
      butlerWorkspaceContext,
      butlerReferences,
    },
    {
      setAccessDrafts,
      setRequestDraftState,
      setRequestContext,
      setButlerDraft,
      setButlerDraftOwner,
      setButlerSource,
      setButlerWorkspaceContext,
      setButlerReferences,
      clearDrafts,
    },
  ] = useDraftStore();
  const [miaoVoiceExpanded, setMiaoVoiceExpanded] = useState(false);
  const [miaoVoiceRequest, setMiaoVoiceRequest] = useState<{
    owner: string;
    object: AIAssistObjectReference;
  } | null>(null);
  const voiceHandoff = useRef<AbortSignal | null>(null);
  const [miaoWaterfall, setMiaoWaterfall] = useState(false);
  const requestDraft =
    requestDraftState.owner === workspaceOwner ? requestDraftState.text : '';
  const selectedRequest =
    requestContext?.owner === workspaceOwner ? requestContext : null;
  const requestHandoffGeneration = useRef(0);
  const sessionToken = session.token;
  const refreshSessionBootstrap = session.refreshBootstrap;
  const selectedReference = selectedRequest?.object
    ? persistentAssistReference(selectedRequest.object)
    : null;
  const requestReferences =
    selectedRequest?.references ||
    (selectedReference ? [selectedReference] : []);
  const [requestComposer, setRequestComposer] = useState<{
    owner: string;
    presentation?: 'miaoCard';
  } | null>(null);
  const requestComposerHandle = useRef<AIRequestComposerHandle>(null);
  const requestComposerOpen = requestComposer?.owner === workspaceOwner;
  const miaoKeyboardComposer =
    requestComposerOpen && requestComposer?.presentation === 'miaoCard';
  const closeRequestComposer = useCallback(() => setRequestComposer(null), []);
  useEffect(() => {
    return () => {
      requestHandoffGeneration.current += 1;
    };
  }, [workspaceOwner, requestComposerOpen, selectedRequest, requestDraftState]);
  useEffect(() => {
    let wasActive = AppState.currentState === 'active';
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        requestHandoffGeneration.current += 1;
        wasActive = false;
        return;
      }

      // The server-side Agent catalog can be published while the app is in
      // the background. Refresh the authenticated session when the app comes
      // back to the foreground so “我的 Agent” and its recommendation list
      // see the latest registered identities without expanding user access.
      if (
        !wasActive &&
        sessionToken &&
        typeof refreshSessionBootstrap === 'function'
      ) {
        refreshSessionBootstrap(sessionToken, false).catch(() => undefined);
      }
      wasActive = true;
    });
    return () => subscription.remove();
  }, [refreshSessionBootstrap, sessionToken]);
  const [selectedMiaoTask, setSelectedMiaoTask] = useState<{
    owner: string;
    task: AITaskDTO;
  } | null>(null);
  const miaoTask =
    selectedMiaoTask?.owner === workspaceOwner ? selectedMiaoTask.task : null;
  const [selectedWorkspace, setSelectedWorkspace] = useState<{
    owner: string;
    workspace: AgentWorkspace;
    continuationDraft?: WorkspaceContinuationDraft;
  } | null>(null);
  const agentWorkspace =
    selectedWorkspace?.owner === workspaceOwner
      ? selectedWorkspace.workspace
      : null;
  const updateRequestDraft = (text: string) =>
    setRequestDraftState({ owner: workspaceOwner, text });
  return {
    setRequestComposer,
    setMiaoVoiceRequest,
    clearDrafts,
    setSelectedMiaoTask,
    setSelectedWorkspace,
    setMiaoVoiceExpanded,
    setMiaoWaterfall,
    requestComposerOpen,
    selectedMiaoTask,
    selectedWorkspace,
    sessionToken,
    agentWorkspace,
    miaoTask,
    miaoVoiceRequest,
    accessDrafts,
    butlerDraftOwner,
    butlerDraft,
    butlerReferences,
    setButlerDraft,
    setButlerDraftOwner,
    setButlerSource,
    setButlerReferences,
    setButlerWorkspaceContext,
    selectedRequest,
    requestHandoffGeneration,
    requestReferences,
    setRequestContext,
    updateRequestDraft,
    voiceHandoff,
    setRequestDraftState,
    miaoKeyboardComposer,
    requestComposerHandle,
    requestComposer,
    requestDraft,
    closeRequestComposer,
    setAccessDrafts,
    miaoVoiceExpanded,
    miaoWaterfall,
    butlerSource,
    butlerWorkspaceContext,
  };
}
