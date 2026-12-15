import React from 'react';
import { TaskScreen } from '../TaskScreen';
import { appErrorText, textFor } from '../../shared/i18n';
import { AgentWorkspaceScreen } from '../../features/workspaces/AgentWorkspaceScreen';
import { WorkspaceSubmissionRecovery } from '../../features/workspaces/WorkspaceSubmission';
import { MiaoTaskWorkspace } from '../../features/miao/MiaoTaskWorkspace';
import {
  AIRequestComposer,
  requestComposerPalette,
} from '../../features/ai/AIRequestComposer';
import { workspacePalette } from '../../shared/workspacePalette';

import type { AppNavigation } from './useAppNavigation';

export function renderTaskScreen(navigation: AppNavigation) {
  const {
    session,
    palette,
    workspaceOwner,
    workspaceOwnerRef,
    showToast,
    callExpanded,
    appCallLayerBlocking,
  } = navigation.shell;
  const { allowChatRemoval } = navigation.stack;
  const {
    requestComposerOpen,
    requestComposerHandle,
    requestComposer,
    requestDraft,
    selectedRequest,
    setRequestContext,
    miaoKeyboardComposer,
    setRequestComposer,
    setSelectedWorkspace,
    updateRequestDraft,
    closeRequestComposer,
    setSelectedMiaoTask,
    agentWorkspace,
    selectedWorkspace,
    setAccessDrafts,
    miaoTask,
  } = navigation.drafts;
  const { openThread } = navigation.messages;
  const {
    continueRequestWithButler,
    closeWorkspace,
    openAgentManagement,
    workspaceChatScopeRef,
    workspaceChatScope,
    openTask,
  } = navigation.workspace;
  const { taskOpen, taskCallHostReady, callOverlay } = navigation.presentation;

  const requestComposerContent =
    session.token && requestComposerOpen ? (
      <AIRequestComposer
        ref={requestComposerHandle}
        presentation={requestComposer?.presentation}
        palette={palette}
        language={session.language}
        token={session.token}
        draft={requestDraft}
        scene={selectedRequest?.scene}
        context={selectedRequest?.object}
        references={selectedRequest?.references}
        onRemoveReference={index =>
          setRequestContext(value =>
            value?.owner === workspaceOwner
              ? {
                  ...value,
                  references: value.references?.filter(
                    (_ref, i) => i !== index,
                  ),
                }
              : value,
          )
        }
        onRemoveContext={() =>
          setRequestContext(value =>
            value ? { ...value, object: undefined } : null,
          )
        }
        recovery={
          session.user ? (
            <WorkspaceSubmissionRecovery
              token={session.token}
              userId={session.user.id}
              palette={requestComposerPalette(palette, miaoKeyboardComposer)}
              language={session.language}
              onCreated={workspace => {
                if (workspaceOwnerRef.current !== workspaceOwner) return;
                setRequestComposer(null);
                setSelectedWorkspace({
                  owner: workspaceOwner,
                  workspace,
                });
              }}
            />
          ) : undefined
        }
        onChangeDraft={updateRequestDraft}
        onClose={closeRequestComposer}
        onContinue={continueRequestWithButler}
      />
    ) : null;

  const requestCloseTask = () => {
    if (
      requestComposerOpen &&
      requestComposerHandle.current?.dismissAndroidKeyboard()
    )
      return;
    setRequestComposer(null);
    setSelectedMiaoTask(null);
    if (agentWorkspace) closeWorkspace();
  };
  const taskBackgroundColor = workspacePalette(palette).background;
  const taskContent =
    session.token && taskOpen ? (
      <>
        {requestComposerOpen ? (
          requestComposerContent
        ) : agentWorkspace ? (
          <AgentWorkspaceScreen
            token={session.token}
            userId={session.user?.id || ''}
            workspace={agentWorkspace}
            initialContinuationDraft={
              selectedWorkspace?.owner === workspaceOwner
                ? selectedWorkspace.continuationDraft
                : undefined
            }
            onContinuationDraftConsumed={() =>
              setSelectedWorkspace(current =>
                current?.owner === workspaceOwner &&
                current.workspace.id === agentWorkspace.id
                  ? {
                      owner: current.owner,
                      workspace: current.workspace,
                    }
                  : current,
              )
            }
            agents={session.agents}
            palette={palette}
            language={session.language}
            onClose={closeWorkspace}
            onManageAgents={openAgentManagement}
            onOpenSource={async workspace => {
              if (
                workspaceOwnerRef.current !== workspaceOwner ||
                workspaceChatScopeRef.current !== workspaceChatScope ||
                !workspace.origin
              )
                return;
              const origin = workspace.origin;
              const thread = session.threads.find(
                item =>
                  item.id === origin.threadId &&
                  item.agentId === origin.agentId,
              );
              if (!thread) {
                showToast(
                  textFor(
                    session.language,
                    '原会话已不可用，请刷新后重试。',
                    'The original conversation is unavailable. Refresh and try again.',
                  ),
                );
                return;
              }
              try {
                await session.refreshThreadMessages(thread.id);
                if (
                  workspaceOwnerRef.current !== workspaceOwner ||
                  workspaceChatScopeRef.current !== workspaceChatScope
                )
                  return;
                setSelectedWorkspace(null);
                openThread(thread);
              } catch (issue) {
                if (workspaceOwnerRef.current === workspaceOwner)
                  showToast(
                    appErrorText(
                      session.language,
                      issue,
                      '无法读取原会话，请重试。',
                      'Unable to load the original conversation. Try again.',
                    ),
                  );
              }
            }}
            onNewTask={workspace => {
              if (workspaceOwnerRef.current !== workspaceOwner) return;
              if (workspace.executionMode === 'direct' && workspace.origin) {
                const origin = workspace.origin;
                const thread = session.threads.find(
                  item =>
                    item.id === origin.threadId &&
                    item.agentId === origin.agentId,
                );
                if (!thread) {
                  showToast(
                    textFor(
                      session.language,
                      '原专业 Agent 会话已不可用，请刷新后重试。',
                      'The original Agent conversation is unavailable. Refresh and try again.',
                    ),
                  );
                  return;
                }
                setAccessDrafts(current => ({
                  owner: workspaceOwner,
                  threads: {
                    ...(current.owner === workspaceOwner
                      ? current.threads
                      : {}),
                    [thread.id]: {
                      text: [
                        ...new Set(
                          [
                            workspace.goal,
                            ...workspace.followups,
                            ...workspace.rounds
                              .slice(1)
                              .map(round => round.instruction),
                          ].filter(Boolean),
                        ),
                      ].join('\n\n'),
                      references: workspace.contextRefs.map(reference => ({
                        ...reference,
                      })),
                      agentContextReset: true,
                    },
                  },
                }));
                setSelectedWorkspace(null);
                openThread(thread);
                return;
              }
              setRequestContext({
                owner: workspaceOwner,
                scene: {
                  page: 'miao.workspace',
                  label: textFor(
                    session.language,
                    '妙 · 协作详情',
                    'Miao · Workspace',
                  ),
                  module: {
                    key: 'workspace-details',
                    label: textFor(
                      session.language,
                      '重新发起任务',
                      'Restart a task',
                    ),
                  },
                },
                references: workspace.contextRefs.map(ref => ({
                  ...ref,
                })),
              });
              updateRequestDraft(
                [
                  workspace.goal,
                  ...workspace.followups.map(
                    text =>
                      `${textFor(
                        session.language,
                        '已补充要求',
                        'Additional requirements',
                      )}：${text}`,
                  ),
                ].join('\n\n'),
              );
              setSelectedWorkspace(null);
              setRequestComposer({ owner: workspaceOwner });
            }}
          />
        ) : miaoTask ? (
          <MiaoTaskWorkspace
            token={session.token}
            task={miaoTask}
            agents={session.agents}
            palette={palette}
            language={session.language}
            onClose={() => setSelectedMiaoTask(null)}
            onOpenSource={task => {
              setSelectedMiaoTask(null);
              openTask(task);
            }}
          />
        ) : null}
      </>
    ) : null;
  const taskElement = (
    <TaskScreen
      open={taskOpen}
      owner={workspaceOwner}
      backgroundColor={taskBackgroundColor}
      allowRemoval={() => allowChatRemoval.current}
      onRequestClose={requestCloseTask}
      callExpanded={callExpanded}
      callOwnsBack={callExpanded || appCallLayerBlocking}
      callOverlay={taskCallHostReady ? callOverlay : null}
    >
      {taskContent}
    </TaskScreen>
  );

  return { requestComposerContent, taskElement };
}
