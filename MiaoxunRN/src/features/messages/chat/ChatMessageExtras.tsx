import React from 'react';
import { WorkspaceContextCard } from '../WorkspaceContextCard';
import { WorkspaceMessageAction } from '../WorkspaceMessageAction';
import { AlbumAssistantResults } from '../AlbumAssistantResults';
import { UIPreferenceChatCard } from '../UIPreferenceChatCard';
import type { ChatMessageItemProps } from './chatMessageItemTypes';
import type { MessagePresentation } from './useChatMessagePresentation';

export function ChatMessageExtras({
  message,
  presentation,
}: {
  message: ChatMessageItemProps;
  presentation: MessagePresentation;
}) {
  const {
    messageEnhancement,
    token,
    onConfirmUIPreferences,
    currentUserId,
    thread,
    item,
    palette,
    language,
    contentPreviewCard,
    onOpenWorkspace,
    onRestoreWorkspaceContext,
    albumResultPreviewActive,
    onSelectAlbumResultPhoto,
  } = message;
  const { uiPreviewId, discussionContext, workspaceId, albumOutcome } =
    presentation;
  return (
    <>
      {messageEnhancement}
      {token && uiPreviewId && onConfirmUIPreferences ? (
        <UIPreferenceChatCard
          key={`${token}:${currentUserId}:${thread.id}:${item.id}:${uiPreviewId}`}
          token={token}
          previewId={uiPreviewId}
          palette={palette}
          language={language}
          onConfirm={onConfirmUIPreferences}
        />
      ) : null}
      {contentPreviewCard}
      {token &&
      discussionContext &&
      onOpenWorkspace &&
      onRestoreWorkspaceContext ? (
        <WorkspaceContextCard
          key={`${token}:${currentUserId}:${thread.id}:${item.id}:${discussionContext.id}:${discussionContext.revision}`}
          token={token}
          context={discussionContext}
          agentId={thread.agentId}
          palette={palette}
          language={language}
          historical
          onChangeContext={onRestoreWorkspaceContext}
          onOpenWorkspace={onOpenWorkspace}
        />
      ) : null}
      {token && workspaceId && !discussionContext && onOpenWorkspace ? (
        <WorkspaceMessageAction
          origin={
            thread.agentId && thread.agentId !== 'miaoxun-butler'
              ? { threadId: thread.id, agentId: thread.agentId }
              : undefined
          }
          key={`${token}:${currentUserId}:${thread.id}:${item.id}:${workspaceId}`}
          token={token}
          workspaceId={workspaceId}
          palette={palette}
          language={language}
          onOpen={onOpenWorkspace}
        />
      ) : null}
      {token && albumOutcome === 'found' ? (
        <AlbumAssistantResults
          token={token}
          threadId={thread.id}
          messageId={item.id}
          palette={palette}
          language={language}
          previewActive={albumResultPreviewActive}
          onSelectPhoto={onSelectAlbumResultPhoto}
        />
      ) : null}
    </>
  );
}
