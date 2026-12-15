import React from 'react';
import { Keyboard } from 'react-native';
import { StackActions } from '@react-navigation/native';
import { navigationRef, type RootStackParamList } from './routes';
import { ChatBackGuard } from './messagesRoutes';
import { ThreadSettingsRegistration } from '../threadSettingsSource';
import { groupMembershipForThread } from '../../features/session/sessionMappers';
import { ChatScreen } from '../../features/messages/MessagesScreen';
import { pendingButlerClarification } from '../../features/messages/butlerClarification';
import { appErrorText, textFor } from '../../shared/i18n';

import type { AppNavigation } from './useAppNavigation';

export function renderChatScreen(navigation: AppNavigation) {
  const {
    voiceCallOpen,
    session,
    callExpanded,
    appCallLayerBlocking,
    callController,
    workspaceOwner,
    workspaceOwnerRef,
    showToast,
    renderUserAvatar,
  } = navigation.shell;
  const {
    routeName,
    threadSettingsOpen,
    chatFocused,
    focusedRoute,
    mergedForwardRoute,
    attachmentPreviewOpen,
    allowChatRemoval,
    openPostComposer,
    taskSourceRoute,
  } = navigation.stack;
  const {
    setSelectedWorkspace,
    setAccessDrafts,
    butlerDraft,
    butlerReferences,
    butlerSource,
    butlerWorkspaceContext,
    setButlerDraft,
    setButlerReferences,
    setButlerSource,
    setButlerWorkspaceContext,
    setButlerDraftOwner,
  } = navigation.drafts;
  const {
    openedThread,
    threadSettingsSource,
    openedGroupId,
    openedUnreadMention,
    acknowledgeUnreadMention,
    returnFromUnreadMention,
    receiptActive,
    overlayBlocking,
    receiptScope,
    onTimelineReadable,
    useViewportRead,
    readVisibleMessages,
    typingThreadId,
    typingSnapshot,
    isCurrentTypingThread,
    reportTyping,
    openedContribution,
    closeThread,
    applyOpenedGroupLeave,
    refreshOpenedGroup,
  } = navigation.messages;
  const { profileFlows } = navigation.profile;
  const {
    workspaceChatScopeRef,
    workspaceChatScope,
    openAgentManagement,
    prepareComposerTool,
    contributionScope,
    hasButlerDraft,
    accessDraft,
  } = navigation.workspace;
  const { openGroupAnnouncement } = navigation.media;
  const { chatPalette } = navigation.presentation;

  const showVoiceCallEntry =
    !voiceCallOpen &&
    routeName === 'Chat' &&
    openedThread?.kind === 'direct' &&
    Boolean(openedThread.peerUserId) &&
    !openedThread.agentId &&
    !openedThread.groupId;
  const chatElement =
    session.token && openedThread ? (
      <ChatScreen
        token={session.token}
        threadSettingsOpen={threadSettingsOpen}
        onOpenThreadSettings={() => {
          if (
            !session.user ||
            workspaceChatScopeRef.current !== workspaceChatScope ||
            callExpanded ||
            appCallLayerBlocking ||
            !navigationRef.isReady() ||
            !chatFocused ||
            navigationRef.getCurrentRoute()?.key !== focusedRoute?.key
          )
            return;
          navigationRef.navigate('ThreadSettings', {
            ownerId: session.user.id,
            threadId: openedThread.id,
          });
        }}
        renderThreadSettings={settings => (
          <ThreadSettingsRegistration
            source={threadSettingsSource}
            settings={settings}
          />
        )}
        chatMessageText={session.chatMessageText}
        chatVideoEnabled={session.chatVideoEnabled}
        chatLocationEnabled={session.chatLocationEnabled}
        chatOriginalImageEnabled={session.chatOriginalImageEnabled}
        chatImageAIEnabled={session.chatImageAIEnabled}
        mergedForwardEntry={
          mergedForwardRoute?.params as
            | RootStackParamList['MergedForward']
            | undefined
        }
        onOpenMergedForward={entry => {
          if (!navigationRef.isReady()) return;
          const source = navigationRef.getCurrentRoute();
          if (
            !session.user ||
            workspaceChatScopeRef.current !== workspaceChatScope ||
            source?.key !== focusedRoute?.key ||
            (source?.name !== 'Chat' && source?.name !== 'Butler') ||
            entry.threadId !== openedThread.id ||
            callExpanded ||
            appCallLayerBlocking
          ) {
            return;
          }
          Keyboard.dismiss();
          navigationRef.navigate('MergedForward', {
            ...entry,
            ownerId: session.user.id,
          });
        }}
        onInvalidateMergedForward={() => {
          const state = navigationRef.isReady()
            ? navigationRef.getRootState()
            : undefined;
          if (!mergedForwardRoute || !state) return;
          const sourceIndex = state.routes.findIndex(
            item => item.key === mergedForwardRoute.key,
          );
          if (
            sourceIndex < 0 ||
            (sourceIndex !== state.index &&
              (sourceIndex !== state.index - 1 || !attachmentPreviewOpen))
          )
            return;
          allowChatRemoval.current = true;
          try {
            navigationRef.dispatch(
              StackActions.pop(state.index - sourceIndex + 1),
            );
          } finally {
            allowChatRemoval.current = false;
          }
        }}
        onStartVoiceCall={
          callController && showVoiceCallEntry
            ? () => callController.start(openedThread.id, openedThread.title)
            : undefined
        }
        showVoiceCallEntry={showVoiceCallEntry}
        voiceCallUnavailableReason={
          !callController && showVoiceCallEntry
            ? session.chatVoiceCalls?.enabled
              ? textFor(
                  session.language,
                  '此设备暂时无法发起语音通话。',
                  'Voice calls are unavailable on this device.',
                )
              : textFor(
                  session.language,
                  '当前服务尚未开放语音通话。',
                  'Voice calls are currently disabled on the server.',
                )
            : undefined
        }
        voiceCallOpen={voiceCallOpen}
        chatMessageReceipts={session.chatMessageReceipts}
        chatGroupMessageReceipts={session.chatGroupMessageReceipts}
        chatHistoryFiltersEnabled={session.chatHistoryFiltersEnabled}
        chatImageHistoryEnabled={session.chatImageHistoryEnabled}
        chatGroupManagementEnabled={session.chatGroupManagementEnabled}
        groupJoinApprovalEnabled={session.chatGroupJoinApprovalEnabled}
        groupMentionsEnabled={session.chatGroupMentionsEnabled}
        groupMentionAllEnabled={session.chatGroupMentionAllEnabled}
        groupModeratedRecallEnabled={session.chatGroupModeratedRecallEnabled}
        groupMemberMuteEnabled={session.chatGroupMemberMuteEnabled}
        onGroupMuteRejection={session.applyGroupMuteRejection}
        groupMessagePinEnabled={session.chatGroupMessagePinEnabled}
        groupMessagePinSyncVersion={session.groupMessagePinSyncVersion}
        groupAnnouncementReadEnabled={session.chatGroupAnnouncementReadEnabled}
        groupAnnouncementSyncVersion={session.groupAnnouncementSyncVersion}
        onOpenGroupAnnouncement={openGroupAnnouncement}
        onGroupAnnouncementChanged={state => {
          if (openedGroupId)
            session.applyGroupAnnouncementState(
              openedGroupId,
              state.version,
              state.needsConfirmation,
            );
        }}
        openUnreadMention={Boolean(openedUnreadMention)}
        onUnreadMentionRead={acknowledgeUnreadMention}
        onUnreadMentionReturnToLatest={returnFromUnreadMention}
        receiptActive={receiptActive}
        receiptObscured={appCallLayerBlocking || overlayBlocking}
        receiptScope={receiptScope}
        onTimelineReadable={onTimelineReadable}
        onReadVisibleMessages={
          useViewportRead ? readVisibleMessages : undefined
        }
        typingActive={Boolean(typingThreadId)}
        typingParticipants={
          typingSnapshot?.threadId === typingThreadId
            ? typingSnapshot.participants
            : undefined
        }
        onTypingChange={
          typingThreadId && session.canPublishTyping
            ? active => {
                if (isCurrentTypingThread())
                  reportTyping(typingThreadId, active);
              }
            : undefined
        }
        onConfirmUIPreferences={session.confirmUIPreferences}
        workspaceContribution={openedContribution}
        onOpenWorkspace={(workspace, continuationDraft) => {
          if (workspaceChatScopeRef.current !== workspaceChatScope) return;
          setSelectedWorkspace({
            owner: workspaceOwner,
            workspace,
            ...(continuationDraft ? { continuationDraft } : {}),
          });
        }}
        onAuthorizeAlbumAI={async () => openAgentManagement()}
        onAlbumChangeApplied={() => {
          if (workspaceOwnerRef.current !== workspaceOwner) return;
          session.refreshStationContent().catch(error => {
            if (workspaceOwnerRef.current !== workspaceOwner) return;
            showToast(
              appErrorText(
                session.language,
                error,
                '相册操作已完成，小站同步失败。',
                'The album change was saved. Refresh Station to sync.',
              ),
            );
          });
        }}
        onOpenAgentAccess={openAgentManagement}
        onPublishComic={draft => {
          if (
            workspaceOwnerRef.current !== workspaceOwner ||
            workspaceChatScopeRef.current !== workspaceChatScope
          )
            return;
          openPostComposer(draft);
        }}
        albums={session.stationContent.albums}
        mediaAssets={session.stationContent.mediaAssets}
        onPrepareComposerTool={prepareComposerTool}
        agentGrantedScopes={
          session.ownedAgents.find(
            agent => agent.id === openedThread.agentId && agent.enabled,
          )?.grantedScopes || []
        }
        key={`${workspaceOwner}:${openedThread.id}${contributionScope}`}
        onPreserveDraftForAccess={draft => {
          if (
            openedContribution ||
            workspaceOwnerRef.current !== workspaceOwner ||
            workspaceChatScopeRef.current !== workspaceChatScope
          )
            return;
          setAccessDrafts(current => ({
            owner: workspaceOwner,
            threads: {
              ...(current.owner === workspaceOwner ? current.threads : {}),
              [openedThread.id]: {
                ...draft,
                references: draft.references.map(reference => ({
                  ...reference,
                })),
                ...(draft.groupMentions?.length
                  ? {
                      groupMentions: draft.groupMentions.map(mention => ({
                        ...mention,
                      })),
                    }
                  : {}),
                ...(draft.source ? { source: { ...draft.source } } : {}),
                ...(draft.workspaceContext
                  ? {
                      workspaceContext: {
                        ...draft.workspaceContext,
                      },
                    }
                  : {}),
              },
            },
          }));
        }}
        initialDraft={hasButlerDraft ? butlerDraft : accessDraft?.text}
        initialGroupMentions={accessDraft?.groupMentions}
        initialContextRefs={
          hasButlerDraft ? butlerReferences : accessDraft?.references
        }
        initialAssistSource={
          hasButlerDraft ? butlerSource : accessDraft?.source
        }
        initialWorkspaceContext={
          hasButlerDraft
            ? butlerWorkspaceContext
            : accessDraft?.workspaceContext
        }
        initialReplyTarget={
          hasButlerDraft ? undefined : accessDraft?.replyTarget
        }
        initialAgentContextReset={accessDraft?.agentContextReset}
        initialContentPreviewContext={accessDraft?.contentPreviewContext}
        initialButlerContextReset={
          hasButlerDraft
            ? !butlerWorkspaceContext &&
              Boolean(
                butlerReferences.length &&
                  pendingButlerClarification(openedThread),
              )
            : accessDraft?.butlerContextReset
        }
        onInitialDraftConsumed={() => {
          if (
            openedContribution ||
            workspaceOwnerRef.current !== workspaceOwner ||
            workspaceChatScopeRef.current !== workspaceChatScope
          )
            return;
          setAccessDrafts(current => {
            if (
              current.owner !== workspaceOwner ||
              !current.threads[openedThread.id]
            )
              return current;
            const threads = { ...current.threads };
            delete threads[openedThread.id];
            return { owner: workspaceOwner, threads };
          });
          setButlerDraft('');
          setButlerReferences([]);
          setButlerSource(undefined);
          setButlerWorkspaceContext(undefined);
          setButlerDraftOwner('');
        }}
        onRefreshThread={signal =>
          session.refreshThreadMessages(openedThread.id, signal)
        }
        onLoadHistory={
          session.chatHistoryPaginationEnabled &&
          !openedThread.agentId &&
          (openedThread.kind === 'direct' || openedThread.kind === 'group')
            ? request =>
                session.loadConversationHistory(openedThread.id, request)
            : undefined
        }
        forwardTargets={session.threads.filter(
          candidate =>
            candidate.id !== openedThread.id &&
            !candidate.hidden &&
            !candidate.agentId &&
            ((candidate.kind === 'direct' && Boolean(candidate.peerUserId)) ||
              (Boolean(candidate.groupId) &&
                groupMembershipForThread(candidate) === 'active')),
        )}
        chatMergedForwardEnabled={session.chatMergedForwardEnabled}
        onForwardComplete={(destination, messages) => {
          if (workspaceOwnerRef.current !== workspaceOwner) return;
          session.applyForwardReceipt(destination.id, messages);
        }}
        onForwardSuccess={() =>
          showToast(textFor(session.language, '已转发', 'Forwarded'))
        }
        palette={chatPalette}
        language={session.language}
        currentUserId={session.user?.id || ''}
        currentUserName={session.user?.displayName || ''}
        currentUserAvatarConfig={session.profile.avatarConfig}
        thread={openedThread}
        agents={session.agents}
        renderUserAvatar={renderUserAvatar}
        onBack={closeThread}
        routeFocused={chatFocused}
        renderBackGuard={onBack => (
          <ChatBackGuard
            allowRemoval={() =>
              allowChatRemoval.current ||
              workspaceOwnerRef.current !== workspaceOwner
            }
            onBack={onBack}
          />
        )}
        onSend={(...args) => session.sendMessage(openedThread.id, ...args)}
        onDeleteMessage={messageId =>
          session.deleteMessage(openedThread.id, messageId)
        }
        getDeletedMessageIds={session.getDeletedMessageIds}
        onBatchDeleteMessages={
          session.chatBatchDeleteEnabled &&
          !openedThread.agentId &&
          (openedThread.kind === 'direct' || openedThread.kind === 'group')
            ? messageIds =>
                session.batchDeleteMessages(openedThread.id, messageIds)
            : undefined
        }
        onRecallMessage={(messageId, mode) =>
          mode
            ? session.recallMessage(openedThread.id, messageId, mode)
            : session.recallMessage(openedThread.id, messageId)
        }
        onSetMuted={muted => session.setThreadMuted(openedThread.id, muted)}
        onClearHistory={
          session.chatConversationManagementEnabled &&
          !openedThread.agentId &&
          (openedThread.kind === 'direct' || openedThread.kind === 'group')
            ? () => session.clearConversationHistory(openedThread.id)
            : undefined
        }
        onGroupLeft={applyOpenedGroupLeave}
        onGroupChanged={refreshOpenedGroup}
        onActionError={message =>
          showToast(
            appErrorText(
              session.language,
              message,
              '操作失败',
              'Action failed',
            ),
          )
        }
        onOpenPeerProfile={
          openedThread.peerAiId
            ? () => {
                if (
                  workspaceChatScopeRef.current !== workspaceChatScope ||
                  !navigationRef.isReady() ||
                  navigationRef.getCurrentRoute()?.key !== taskSourceRoute?.key
                )
                  return;
                profileFlows
                  .openPublicProfileByAiId(openedThread.peerAiId || '')
                  .catch(() => undefined);
              }
            : undefined
        }
      />
    ) : null;
  return { chatElement };
}
