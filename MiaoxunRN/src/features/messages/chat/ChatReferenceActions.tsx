import React from 'react';
import { Pressable, Text, StyleSheet, View } from 'react-native';

import { WorkspaceContextCard } from '../WorkspaceContextCard';
import { textFor } from '../../../shared/i18n';

import type { ChatScreenProps } from './chatScreenTypes';
import type { ChatAttachments } from './useChatAttachments';
import type { ChatDraftContext } from './useChatDraftReferences';

type ReferenceActions = {
  screen: Pick<
    ChatScreenProps,
    | 'token'
    | 'palette'
    | 'language'
    | 'currentUserId'
    | 'thread'
    | 'onOpenWorkspace'
  >;
  professional: boolean;
  draft: string;
  messagePalette: ChatScreenProps['palette'];
  isComic: boolean;
  draftContext: ChatDraftContext;
  setReplyTarget: ChatAttachments['reply']['setReplyTarget'];
};

export function renderChatReferenceActions({
  screen,
  professional,
  draft,
  messagePalette,
  isComic,
  draftContext,
  setReplyTarget,
}: ReferenceActions) {
  const { token, palette, language, currentUserId, thread, onOpenWorkspace } =
    screen;
  const {
    contentContext,
    setContentContext,
    contentContextTitle,
    setContentContextTitle,
    setContextRefs,
    setAssistSource,
    workspaceContext,
    setWorkspaceContext,
    contextResetNotice,
    setContextResetNotice,
    clarification,
    handledClarification,
    draftEdited,
    continuingClarification,
    contextReset,
    contextGeneration,
  } = draftContext;
  return isComic && contentContext ? (
    <View
      testID="chat-comic-context-chip"
      style={[
        taskStyles.comicContextChip,
        { backgroundColor: messagePalette.soft },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[taskStyles.comicContextTitle, { color: messagePalette.text }]}
      >
        {textFor(language, '基于', 'Based on')}{' '}
        {contentContextTitle ||
          textFor(language, '当前漫画提案', 'current comic proposal')}
      </Text>
      <Pressable
        testID="chat-comic-context-chip-remove"
        accessibilityRole="button"
        accessibilityLabel={textFor(
          language,
          '移除漫画提案引用',
          'Remove comic proposal reference',
        )}
        onPress={() => {
          draftEdited.current = true;
          contextGeneration.current += 1;
          setContentContext(undefined);
          setContentContextTitle(undefined);
          setContextRefs([]);
        }}
        style={taskStyles.comicContextChipRemove}
      >
        <Text style={{ color: messagePalette.secondaryText }}>×</Text>
      </Pressable>
    </View>
  ) : workspaceContext && token && onOpenWorkspace ? (
    <WorkspaceContextCard
      key={`${token}:${currentUserId}:${thread.id}:${workspaceContext.id}:${
        workspaceContext.revision
      }:${workspaceContext.currentRound}:${workspaceContext.nodeId || ''}`}
      token={token}
      context={workspaceContext}
      agentId={thread.agentId}
      palette={messagePalette}
      language={language}
      draft={draft}
      onOpenWorkspace={onOpenWorkspace}
      onChangeContext={context => {
        draftEdited.current = true;
        contextGeneration.current += 1;
        setWorkspaceContext(context);
      }}
      onRemove={() => {
        draftEdited.current = true;
        continuingClarification.current = false;
        contextReset.current = true;
        contextGeneration.current += 1;
        handledClarification.current = clarification?.messageId || null;
        setContextResetNotice(true);
        setContextRefs([]);
        setReplyTarget(null);
        setWorkspaceContext(undefined);
      }}
    />
  ) : contextResetNotice ? (
    <View
      testID="chat-context-reset-notice"
      style={taskStyles.contextResetNotice}
    >
      <Text style={{ color: palette.secondaryText }}>
        {textFor(
          language,
          '移除关联后将开始新的需求，不沿用之前的素材和待续需求。',
          'Removing this task link starts a new request without previous references or pending follow-ups.',
        )}
      </Text>
    </View>
  ) : professional && clarification ? (
    <Pressable
      testID="chat-agent-new-request"
      accessibilityRole="button"
      accessibilityLabel={textFor(
        language,
        '开始新的需求',
        'Start a new request',
      )}
      style={taskStyles.contextResetNotice}
      onPress={() => {
        draftEdited.current = true;
        continuingClarification.current = false;
        contextReset.current = true;
        contextGeneration.current += 1;
        handledClarification.current = clarification.messageId;
        setContextRefs([]);
        setAssistSource(undefined);
        setContextResetNotice(true);
      }}
    >
      <Text style={{ color: palette.secondaryText }}>
        {textFor(
          language,
          '正在补充上个需求 · 点击开始新的需求',
          'Following up on the previous request · Start a new request',
        )}
      </Text>
    </Pressable>
  ) : undefined;
}
const taskStyles = StyleSheet.create({
  comicContextChip: {
    minHeight: 36,
    marginHorizontal: 12,
    marginBottom: 6,
    paddingLeft: 12,
    paddingRight: 6,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  comicContextChipRemove: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  comicContextTitle: { flex: 1 },
  contextResetNotice: { paddingHorizontal: 16, paddingVertical: 8 },
});
