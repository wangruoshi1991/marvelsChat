import type { NavigatorState } from './useNavigationState';
import type { AIContextReference, AITaskDTO } from '../../models/aiTask';
import {
  missingContextScopes,
  persistentAssistReference,
} from '../../features/ai/assistContext';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { useCallback, useMemo, useRef } from 'react';
import { StackActions } from '@react-navigation/native';
import { navigationRef } from './routes';
import { useComposerTool } from './useComposerTool';
import { workspaceAssistContext } from '../../features/assist/workspaceAssistContext';
import { appErrorText, textFor } from '../../shared/i18n';
import {
  AIAssistObjectReference,
  AIAssistScene,
} from '../../features/assist/aiAssistTypes';
import { AgentWorkspace } from '../../models/agentWorkspace';
import {
  WorkspaceDiscussionContext,
  workspaceDiscussionContext,
} from '../../models/workspaceContext';
import {
  assistMessageLimit,
  buildAssistMessage,
} from '../../features/assist/assistRequest';
import type { AssistMessageSource } from '../../features/assist/assistMessageSource';
import { agentScopeListLabel } from '../../features/agents/agentPresentation';
import { useNavigatorWorkspace } from '../../features/workspaces/useNavigatorWorkspace';
import type { useMessageNavigation } from './useMessageNavigation';

export function useWorkspaceActions(
  navigatorState: NavigatorState,
  messages: ReturnType<typeof useMessageNavigation>,
) {
  const {
    workspaceOwner,
    selectedTab,
    voiceCallOpen,
    session,
    secondFloorOpen,
    secondFloorTool,
    selectedStationTab,
    selectedMessageTab,
    showToast,
    workspaceOwnerRef,
    closeSecondFloor,
    setSelectedTab,
    setSelectedMessageTab,
    setSelectedStationTab,
  } = navigatorState.shell;
  const {
    taskSourceRoute,
    rootFocused,
    isPostComposerOpen,
    setWorkspaceContribution,
    setUnreadMentionEntry,
    setActiveThread,
    allowChatRemoval,
  } = navigatorState.stack;
  const {
    agentWorkspace,
    requestComposerOpen,
    miaoTask,
    miaoVoiceRequest,
    accessDrafts,
    butlerDraftOwner,
    butlerDraft,
    butlerReferences,
    setSelectedWorkspace,
    setButlerDraft,
    setButlerDraftOwner,
    setButlerSource,
    setButlerReferences,
    setButlerWorkspaceContext,
    selectedRequest,
    requestHandoffGeneration,
    requestReferences,
    setRequestContext,
    setRequestComposer,
    updateRequestDraft,
    voiceHandoff,
    setMiaoVoiceRequest,
    setSelectedMiaoTask,
    setRequestDraftState,
  } = navigatorState.drafts;
  const { openedContribution, openedThread, openThread } = messages;

  const contributionScope = openedContribution
    ? `:${openedContribution.workspace.id}:${openedContribution.step.id}`
    : '';
  const workspaceChatScope = `${workspaceOwner}:${
    taskSourceRoute?.key || 'Root'
  }:${openedThread?.id || ''}:${
    agentWorkspace?.id || ''
  }:${requestComposerOpen}${contributionScope}`;
  const workspaceChatScopeRef = useRef(workspaceChatScope);
  workspaceChatScopeRef.current = workspaceChatScope;
  const miaoVoiceActive =
    selectedTab === 'agents' &&
    !voiceCallOpen &&
    rootFocused &&
    !requestComposerOpen &&
    !miaoTask &&
    !agentWorkspace &&
    !isPostComposerOpen;
  const isCurrentMiaoVoice = useCurrentScope(
    miaoVoiceActive ? workspaceOwner : null,
  );
  const activeMiaoVoiceRequest =
    miaoVoiceActive && miaoVoiceRequest?.owner === workspaceOwner
      ? miaoVoiceRequest
      : undefined;
  const prepareComposerTool = useComposerTool(
    navigatorState.shell,
    workspaceChatScope,
    workspaceChatScopeRef,
  );
  const accessDraft =
    accessDrafts.owner === workspaceOwner && openedThread && !openedContribution
      ? accessDrafts.threads[openedThread.id]
      : undefined;
  const hasButlerDraft =
    openedThread?.agentId === 'miaoxun-butler' &&
    !openedContribution &&
    butlerDraftOwner === workspaceOwner &&
    (Boolean(butlerDraft.trim()) ||
      butlerReferences.length > 0 ||
      !accessDraft);
  const currentScene = useMemo<AIAssistScene>(() => {
    const t = (zh: string, en: string) => textFor(session.language, zh, en);
    const source = taskSourceRoute?.name;
    if (source === 'Butler' || source === 'Chat')
      return {
        page: source === 'Butler' ? 'messages.butler' : 'messages.chat',
        label: t('讯 · 对话', 'Xun · Conversation'),
        module: {
          key: 'conversation',
          label: openedThread?.title || t('对话', 'Conversation'),
        },
      };
    if (secondFloorOpen) {
      const names = {
        albums: t('相册', 'Albums'),
        files: t('文件', 'Files'),
        relationships: t('关系', 'People'),
        assets: t('资产', 'Assets'),
        information: t('信息海', 'Inbox'),
        permissions: t('权限', 'Access'),
        publish: t('发布', 'Publish'),
        settings: t('设置', 'Settings'),
      };
      const label = secondFloorTool
        ? names[secondFloorTool]
        : t('入口', 'Home');
      return {
        page: `second-floor.${secondFloorTool || 'home'}`,
        label:
          selectedTab === 'station'
            ? t(`我 · ${label}`, `Me · ${label}`)
            : t(`讯 · 二楼 · ${label}`, `Xun · Second floor · ${label}`),
      };
    }
    if (selectedTab === 'agents')
      return {
        page: 'miao.feed',
        label: t('妙 · 任务动态', 'Miao · Tasks'),
        module: { key: 'task-feed', label: t('任务动态', 'Task feed') },
      };
    if (selectedTab === 'station') {
      const names = {
        home: t('个人管理', 'Personal management'),
        creations: t('我的成果', 'My outcomes'),
        builder: t('建站', 'Site builder'),
        timeline: t('动态', 'Posts'),
        posts: t('动态', 'Posts'),
        agents: t('我的 Agent', 'My Agents'),
      };
      return {
        page: `station.${
          selectedStationTab === 'timeline' ? 'posts' : selectedStationTab
        }`,
        label: t(
          `我 · ${names[selectedStationTab]}`,
          `Me · ${names[selectedStationTab]}`,
        ),
      };
    }
    return { page: `messages.${selectedMessageTab}`, label: t('讯', 'Xun') };
  }, [
    session.language,
    taskSourceRoute?.name,
    openedThread?.title,
    secondFloorOpen,
    secondFloorTool,
    selectedTab,
    selectedStationTab,
    selectedMessageTab,
  ]);
  const openAgentWorkspaceParticipant = useCallback(
    (workspace: AgentWorkspace, step: AgentWorkspace['steps'][number]) => {
      const thread = session.threads.find(
        item => item.agentId === step.agentId,
      );
      if (!thread) {
        showToast(
          textFor(
            session.language,
            '这个 Agent 还没有可用会话，请先添加后再查看协作贡献。',
            'Add this Agent before opening its collaboration contribution.',
          ),
        );
        return;
      }
      setWorkspaceContribution({
        owner: workspaceOwner,
        threadId: thread.id,
        contribution: { workspace, step },
      });
      openThread(thread);
    },
    [
      openThread,
      session.language,
      session.threads,
      setWorkspaceContribution,
      showToast,
      workspaceOwner,
    ],
  );

  const closeWorkspace = () => {
    if (workspaceOwnerRef.current !== workspaceOwner) return;
    setSelectedWorkspace(null);
    session.refreshStationContent().catch(error => {
      if (workspaceOwnerRef.current !== workspaceOwner) return;
      showToast(
        appErrorText(
          session.language,
          error,
          '无法刷新成果，请重新进入成果页。',
          'Unable to refresh outcomes. Reopen the outcomes page.',
        ),
      );
    });
  };

  const openAgentThread = useCallback(
    (agentId: string) => {
      const thread = session.threads.find(item => item.agentId === agentId);
      if (!thread) {
        showToast(
          textFor(
            session.language,
            '这个 Agent 还没有可用会话，请先添加。',
            'Add this agent before opening its chat.',
          ),
        );
        return;
      }
      openThread(thread);
    },
    [openThread, session.language, session.threads, showToast],
  );

  const composeWithButler = useCallback(
    (
      draft = '',
      references: AIContextReference[] = [],
      source?: AssistMessageSource,
      taskContext?: WorkspaceDiscussionContext,
    ) => {
      const thread = session.threads.find(
        item => item.agentId === 'miaoxun-butler',
      );
      if (!thread) {
        showToast(
          textFor(
            session.language,
            '请先在我页的 Agent 中添加妙讯管家。',
            'Add the Miao assistant first.',
          ),
        );
        return false;
      }
      setButlerDraft(draft);
      setButlerDraftOwner(workspaceOwner);
      setButlerSource(source || { currentPage: currentScene.page });
      setButlerReferences(references);
      setButlerWorkspaceContext(taskContext);
      openThread(thread);
      return true;
    },
    [
      openThread,
      session.language,
      session.threads,
      setButlerDraft,
      setButlerDraftOwner,
      setButlerReferences,
      setButlerSource,
      setButlerWorkspaceContext,
      showToast,
      workspaceOwner,
      currentScene.page,
    ],
  );
  const readRequestWorkspace = useNavigatorWorkspace(session.token);
  const continueRequestWithButler = async (message: string) => {
    let taskContext: WorkspaceDiscussionContext | undefined;
    if (selectedRequest?.object?.kind === 'agent-workspace') {
      const scope = workspaceChatScope;
      const generation = requestHandoffGeneration.current;
      const { latest, stale } = await readRequestWorkspace(
        selectedRequest.object,
        requestReferences,
      );
      if (
        workspaceOwnerRef.current !== workspaceOwner ||
        workspaceChatScopeRef.current !== scope ||
        requestHandoffGeneration.current !== generation
      )
        return false;
      // This read supplies display facts and permission. The selected version
      // is retained so a later change is never silently treated as reviewed.
      taskContext = workspaceDiscussionContext(latest);
      if (stale) {
        setRequestContext(current =>
          current?.owner === workspaceOwner && current.object?.id === latest.id
            ? {
                ...current,
                object: workspaceAssistContext(
                  latest,
                  session.agents,
                  session.language,
                ),
                scene: workspaceAssistContext(
                  latest,
                  session.agents,
                  session.language,
                ).scene!,
              }
            : current,
        );
        throw new Error(
          '任务已更新，已显示当前任务。请核对轮次和成果后再次进入讨论；输入原文已保留。',
        );
      }
    }
    if (
      message.length > assistMessageLimit ||
      !composeWithButler(
        message,
        requestReferences,
        {
          currentPage: selectedRequest?.scene.page || currentScene.page,
        },
        taskContext,
      )
    )
      return false;
    setRequestComposer(null);
    updateRequestDraft('');
    setRequestContext(null);
    return true;
  };
  const submitMiaoVoice = async (
    transcript: string,
    request: object | undefined,
    signal: AbortSignal,
  ) => {
    if (
      signal.aborted ||
      !isCurrentMiaoVoice() ||
      (request && request !== activeMiaoVoiceRequest) ||
      (voiceHandoff.current && !voiceHandoff.current.aborted)
    )
      return;
    const spoken = transcript.trim();
    if (!spoken) return;
    voiceHandoff.current = signal;
    const task = request ? activeMiaoVoiceRequest?.object : undefined;
    const scene = task?.scene || currentScene;
    const reference = task ? persistentAssistReference(task) : null;
    const references = reference ? [reference] : [];
    const message = buildAssistMessage(spoken, scene, task, session.language);
    const t = (zh: string, en: string) => textFor(session.language, zh, en);
    try {
      if (message.length > assistMessageLimit)
        throw new Error(
          t(
            `需求和上下文最多 ${assistMessageLimit} 字，请精简后重试。`,
            `Shorten the request and context to ${assistMessageLimit} characters and try again.`,
          ),
        );
      const thread = session.threads.find(
        candidate => candidate.agentId === 'miaoxun-butler',
      );
      if (!thread)
        throw new Error(
          t(
            '请先在我页的 Agent 中添加妙讯管家。',
            'Add the Miao assistant in Me first.',
          ),
        );
      const scopes =
        session.ownedAgents.find(
          agent => agent.id === thread.agentId && agent.enabled,
        )?.grantedScopes || [];
      const missing = missingContextScopes(references, scopes);
      if (missing.length)
        throw new Error(
          t(
            `读取所选内容需要${agentScopeListLabel(
              missing,
              session.language,
            )}授权。`,
            `Selected content requires access: ${agentScopeListLabel(
              missing,
              session.language,
            )}.`,
          ),
        );
      let taskContext: WorkspaceDiscussionContext | undefined;
      if (task?.kind === 'agent-workspace') {
        const { latest, stale } = await readRequestWorkspace(task, references);
        if (signal.aborted || !isCurrentMiaoVoice()) return;
        if (stale)
          throw new Error(
            t(
              '任务已更新，请重新选择任务后再说一次。',
              'The task changed. Select it again and speak again.',
            ),
          );
        taskContext = workspaceDiscussionContext(latest);
      }
      if (signal.aborted || !isCurrentMiaoVoice()) return;
      if (session.isMessageSendInFlight(thread.id))
        throw new Error(
          t(
            '上一条需求仍在发送，请稍后再试。',
            'The previous request is still sending. Try again shortly.',
          ),
        );
      setMiaoVoiceRequest(null);
      openThread(thread);
      const sent = await session.sendMessage(
        thread.id,
        message,
        undefined,
        null,
        references,
        { currentPage: scene.page },
        taskContext ? undefined : true,
        taskContext,
      );
      if (!sent && workspaceOwnerRef.current === workspaceOwner)
        showToast(
          t(
            '语音需求发送未完成，请在妙讯管家聊天中核对。',
            'The voice request was not sent. Check the Butler conversation.',
          ),
        );
    } finally {
      if (voiceHandoff.current === signal) voiceHandoff.current = null;
    }
  };
  const openTaskInbox = useCallback(() => {
    closeSecondFloor();
    setSelectedTab('messages');
    setSelectedMessageTab('tasks');
  }, [closeSecondFloor, setSelectedMessageTab, setSelectedTab]);
  const openAgentManagement = () => {
    setSelectedWorkspace(null);
    setSelectedMiaoTask(null);
    setRequestComposer(null);
    setUnreadMentionEntry(null);
    setActiveThread(null);
    setWorkspaceContribution(null);
    session.setActiveThreadId(null);
    closeSecondFloor();
    setSelectedStationTab('agents');
    setSelectedTab('station');
    if (navigationRef.isReady() && navigationRef.canGoBack()) {
      allowChatRemoval.current = true;
      try {
        navigationRef.dispatch(StackActions.popToTop());
      } finally {
        allowChatRemoval.current = false;
      }
    }
  };
  const openTask = useCallback(
    (task: AITaskDTO) => {
      if (task.kind === 'site_draft') {
        setSelectedMiaoTask({ owner: workspaceOwner, task });
        return;
      }
      const thread = session.threads.find(item => item.id === task.threadId);
      if (thread) openThread(thread);
      else
        showToast(
          textFor(
            session.language,
            '任务所属对话已不可用，请刷新后重试。',
            'This conversation is unavailable. Refresh and try again.',
          ),
        );
    },
    [
      openThread,
      session.language,
      session.threads,
      setSelectedMiaoTask,
      showToast,
      workspaceOwner,
    ],
  );

  const openObjectRequest = useCallback(
    (object: AIAssistObjectReference, presentation?: 'miaoCard') => {
      const scene = object.scene || currentScene;
      setRequestContext({
        owner: workspaceOwner,
        scene,
        object: { ...object, scene },
      });
      setRequestDraftState({
        owner: workspaceOwner,
        text: '',
      });
      setRequestComposer({ owner: workspaceOwner, presentation });
    },
    [
      currentScene,
      setRequestComposer,
      setRequestContext,
      setRequestDraftState,
      workspaceOwner,
    ],
  );
  const askButler = (object: AIAssistObjectReference) => {
    if (miaoVoiceActive && object.scene?.page === 'miao.feed') {
      setMiaoVoiceRequest({ owner: workspaceOwner, object });
    } else {
      openObjectRequest(object);
    }
  };

  return {
    continueRequestWithButler,
    closeWorkspace,
    openAgentManagement,
    workspaceChatScopeRef,
    workspaceChatScope,
    openTask,
    openObjectRequest,
    openAgentWorkspaceParticipant,
    openAgentThread,
    composeWithButler,
    openTaskInbox,
    miaoVoiceActive,
    currentScene,
    activeMiaoVoiceRequest,
    submitMiaoVoice,
    prepareComposerTool,
    contributionScope,
    hasButlerDraft,
    accessDraft,
    askButler,
  };
}
