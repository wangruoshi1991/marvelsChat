import type { AssistMessageSource } from '../../assist';
import type { AIContextReference } from '../../../models/aiTask';
import { missingContextScopes } from '../../ai';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { GroupMentionInput } from '../../../models/api';
import type {
  ContentPreview,
  ContentPreviewContext,
} from '../../../models/chatContentPreview';
import type { WorkspaceDiscussionContext } from '../../../models/workspaceContext';
import { displayText, textFor } from '../../../shared/i18n';
import type { ChatMessage } from '../../session';
import { agentScopeListLabel } from '../../agents/public';
import { agentReplyPresentation } from '../agentReplyPresentation';
import { pendingConversationClarification } from '../butlerClarification';

import type { ChatScreenProps } from './chatScreenTypes';
import type { ChatAttachments } from './useChatAttachments';

type DraftReferenceOptions = {
  screen: Pick<
    ChatScreenProps,
    | 'language'
    | 'thread'
    | 'token'
    | 'currentUserId'
    | 'agents'
    | 'onActionError'
    | 'initialDraft'
    | 'initialGroupMentions'
    | 'initialContextRefs'
    | 'initialAssistSource'
    | 'initialReplyToMessageId'
    | 'initialReplyTarget'
    | 'initialButlerContextReset'
    | 'initialAgentContextReset'
    | 'initialWorkspaceContext'
    | 'agentGrantedScopes'
    | 'initialContentPreviewContext'
    | 'onPreserveDraftForAccess'
    | 'onInitialDraftConsumed'
  >;
  attachments: ChatAttachments;
  professional: boolean;
  isAlbumAssistant: boolean;
  submitting: React.RefObject<boolean>;
  draft: string;
  draftMentions: GroupMentionInput[];
  setComposerDraft: (value: {
    text: string;
    mentions: GroupMentionInput[];
  }) => void;
  setDraft: React.Dispatch<React.SetStateAction<string>>;
};

export function useChatDraftReferences({
  screen,
  attachments,
  professional,
  isAlbumAssistant,
  submitting,
  draft,
  draftMentions,
  setComposerDraft,
  setDraft,
}: DraftReferenceOptions) {
  const {
    language,
    thread,
    token,
    currentUserId,
    agents,
    onActionError,
    initialDraft,
    initialGroupMentions,
    initialContextRefs,
    initialAssistSource,
    initialReplyToMessageId,
    initialReplyTarget,
    initialButlerContextReset,
    initialAgentContextReset,
    initialWorkspaceContext,
    agentGrantedScopes,
    initialContentPreviewContext,
    onPreserveDraftForAccess,
    onInitialDraftConsumed,
  } = screen;
  const { chatScope, chatScopeRef, chatScopeActive } = attachments.scope;
  const { replyTarget, setReplyTarget, isReplyDeleted, isReplyRecalled } =
    attachments.reply;
  const [contentContext, setContentContext] = useState<ContentPreviewContext>();
  const [contentContextTitle, setContentContextTitle] = useState<string>();

  const initialContextReset = professional
    ? initialAgentContextReset
    : initialButlerContextReset;

  const [contextRefs, setContextRefs] = useState<AIContextReference[]>([]);

  const contextRefsRef = useRef(contextRefs);
  contextRefsRef.current = contextRefs;
  const [assistSource, setAssistSource] = useState<AssistMessageSource>();
  const [workspaceContext, setWorkspaceContext] =
    useState<WorkspaceDiscussionContext>();
  const [contextResetNotice, setContextResetNotice] = useState(false);

  const clarification = useMemo(
    () =>
      pendingConversationClarification(
        thread,
        agents.find(agent => agent.key === thread.agentId)?.version,
      ),
    [thread, agents],
  );
  const handledClarification = useRef<string | null>(null);
  const draftEdited = useRef(false);
  const continuingClarification = useRef(false);
  const contextReset = useRef(false);
  const contextGeneration = useRef(0);
  const contextWarning = (references: AIContextReference[]) => {
    const missingScopes = agentGrantedScopes
      ? missingContextScopes(references, agentGrantedScopes)
      : [];
    return missingScopes.length
      ? textFor(
          language,
          `读取所选内容需要${agentScopeListLabel(missingScopes, language)}授权`,
          `Selected content requires access: ${agentScopeListLabel(
            missingScopes,
            language,
          )}`,
        )
      : undefined;
  };
  const contextAccessWarning = contextWarning(contextRefs);

  const initialReplyId = initialReplyTarget?.id ?? initialReplyToMessageId;
  const preserveDraftForAccess = useCallback(
    () =>
      onPreserveDraftForAccess?.({
        ...(contentContext
          ? { contentPreviewContext: { ...contentContext } }
          : {}),
        text: draft,
        ...(draftMentions.length ? { groupMentions: draftMentions } : {}),
        references: contextRefs.map(reference => ({ ...reference })),
        ...(assistSource ? { source: { ...assistSource } } : {}),
        ...(replyTarget &&
        !isReplyDeleted(replyTarget.id, replyTarget.historyRevision)
          ? { replyTarget: { ...replyTarget } }
          : {}),
        ...(contextReset.current
          ? professional
            ? { agentContextReset: true }
            : { butlerContextReset: true }
          : {}),
        ...(workspaceContext
          ? { workspaceContext: { ...workspaceContext } }
          : {}),
      }),
    [
      assistSource,
      contextRefs,
      draft,
      draftMentions,
      isReplyDeleted,
      onPreserveDraftForAccess,
      replyTarget,
      workspaceContext,
      professional,
      contentContext,
    ],
  );

  const restoreWorkspaceContext = (context: WorkspaceDiscussionContext) => {
    if (contextRefs.length || replyTarget) {
      onActionError(
        textFor(
          language,
          '请先移除其他素材或取消回复，再讨论原任务。',
          'Remove other references or the reply before discussing this task.',
        ),
      );
      return;
    }
    draftEdited.current = true;
    continuingClarification.current = false;
    contextReset.current = false;
    contextGeneration.current += 1;
    setContextResetNotice(false);
    setWorkspaceContext(context);
  };

  const selectPreviewContext = (preview: ContentPreview) => {
    draftEdited.current = true;
    contextGeneration.current += 1;
    setContentContext({
      id: preview.id,
      revision: preview.revision,
    });
    setContentContextTitle(preview.snapshot.title);
    setReplyTarget(null);
    setWorkspaceContext(undefined);
    contextReset.current = false;
    setContextResetNotice(false);
    setContextRefs(
      preview.sources.flatMap(source =>
        source.type === 'station-photo' ||
        source.type === 'station-diary' ||
        source.type === 'chat-message'
          ? [
              {
                kind: source.type,
                id: source.id,
                title: source.title,
              } as AIContextReference,
            ]
          : [],
      ),
    );
  };
  const editWorkspaceDiscussion = (message: ChatMessage) => {
    const context = message.metadata?.workspaceContext;
    if (!context || draft.trim() || contextRefs.length || replyTarget) {
      onActionError(
        textFor(
          language,
          '请先处理当前输入，再重新编辑这条讨论。',
          'Finish the current draft before editing this discussion.',
        ),
      );
      return;
    }
    draftEdited.current = true;
    continuingClarification.current = false;
    contextReset.current = false;
    contextGeneration.current += 1;
    setContextResetNotice(false);
    setWorkspaceContext(context);
    setDraft(message.content);
  };
  const editAgentMessage = (message: ChatMessage) => {
    if (
      draft.trim() ||
      contextRefs.length ||
      replyTarget ||
      workspaceContext ||
      contentContext
    ) {
      onActionError(
        textFor(
          language,
          '请先处理当前输入，再编辑这条消息。',
          'Finish the current draft before editing this message.',
        ),
      );
      return;
    }
    draftEdited.current = true;
    continuingClarification.current = false;
    contextReset.current = true;
    contextGeneration.current += 1;
    setContextResetNotice(true);
    setAssistSource(undefined);
    setDraft(message.content);
  };
  const editFailedMention = (message: ChatMessage) => {
    if (draft.length || replyTarget || submitting.current) {
      onActionError(
        textFor(
          language,
          '请先处理当前草稿，再编辑失败消息。',
          'Finish the current draft before editing the failed message.',
        ),
      );
      return;
    }
    draftEdited.current = true;
    setComposerDraft({ text: message.content, mentions: [] });
  };

  const removeContextReference = (index: number) => {
    if (
      !chatScopeActive.current ||
      chatScopeRef.current !== chatScope ||
      submitting.current
    )
      return;
    const selected = contextRefs[index];
    const current = contextRefsRef.current;
    const next = current.filter(
      item => item.kind !== selected?.kind || item.id !== selected.id,
    );
    if (next.length === current.length) return;
    draftEdited.current = true;
    if (continuingClarification.current) {
      if (isAlbumAssistant && selected?.kind === 'station-album') {
        continuingClarification.current = false;
        handledClarification.current = clarification?.messageId || null;
        setAssistSource(undefined);
      }
      contextReset.current = true;
      contextGeneration.current += 1;
      setContextResetNotice(true);
    }
    contextRefsRef.current = next;
    setContextRefs(next);
  };

  // Restore a saved draft only after clearing the previous conversation's context.
  useEffect(() => {
    setComposerDraft({ text: '', mentions: [] });
    setContextRefs([]);
    setAssistSource(undefined);
    setWorkspaceContext(undefined);
    setContentContext(undefined);
    setContentContextTitle(undefined);

    contextReset.current = false;
    contextGeneration.current += 1;
    setContextResetNotice(false);
  }, [token, currentUserId, thread.id, setComposerDraft]);
  useEffect(() => {
    if (
      !initialDraft &&
      !initialContextRefs?.length &&
      !initialAssistSource &&
      !initialReplyId &&
      !initialContextReset &&
      !initialWorkspaceContext &&
      !initialContentPreviewContext
    ) {
      return;
    }
    const restoredReply =
      (initialReplyId &&
        thread.messages.find(message => message.id === initialReplyId)) ||
      (initialReplyTarget?.threadId === thread.id ? initialReplyTarget : null);
    const availableReply =
      restoredReply &&
      !initialWorkspaceContext &&
      !isReplyDeleted(restoredReply.id, restoredReply.historyRevision) &&
      !restoredReply.recalledAt &&
      !isReplyRecalled(restoredReply.id)
        ? restoredReply
        : null;
    draftEdited.current = Boolean(
      initialDraft?.trim() ||
        initialContextRefs?.length ||
        availableReply ||
        initialContextReset ||
        initialWorkspaceContext,
    );
    contextReset.current =
      !initialWorkspaceContext && initialContextReset === true;
    contextGeneration.current += 1;
    if (contextReset.current)
      handledClarification.current = clarification?.messageId || null;
    setContextResetNotice(
      !initialWorkspaceContext && initialContextReset === true,
    );
    continuingClarification.current = Boolean(
      !initialWorkspaceContext &&
        clarification &&
        initialContextRefs?.length === clarification.references.length &&
        initialContextRefs.every((reference, index) => {
          const original = clarification.references[index];
          return (
            reference.kind === original.kind &&
            reference.id === original.id &&
            reference.version === original.version
          );
        }),
    );
    setComposerDraft({
      text: initialDraft || '',
      mentions: initialGroupMentions || [],
    });
    setContextRefs(initialWorkspaceContext ? [] : initialContextRefs || []);
    setWorkspaceContext(initialWorkspaceContext);
    setContentContext(initialContentPreviewContext);
    setAssistSource(initialAssistSource);
    setReplyTarget(
      availableReply
        ? {
            ...availableReply,
            content: displayText(
              language,
              agentReplyPresentation(availableReply, thread.agentId, language),
            ),
          }
        : null,
    );
    onInitialDraftConsumed?.();
  }, [
    clarification,
    initialContextRefs,
    initialDraft,
    initialGroupMentions,
    initialAssistSource,
    initialReplyId,
    initialReplyTarget,
    initialContextReset,
    initialWorkspaceContext,
    initialContentPreviewContext,
    onInitialDraftConsumed,
    setReplyTarget,
    setComposerDraft,
    isReplyDeleted,
    isReplyRecalled,
    thread.messages,
    thread.id,
    thread.agentId,
    language,
  ]);

  useEffect(() => {
    if (workspaceContext || initialWorkspaceContext || contextReset.current)
      return;
    if (!clarification) {
      if (continuingClarification.current && !draftEdited.current) {
        setContextRefs([]);
        setAssistSource(undefined);
        continuingClarification.current = false;
        contextReset.current = false;
      }
      return;
    }
    if (handledClarification.current === clarification.messageId) return;
    handledClarification.current = clarification.messageId;
    if (draftEdited.current) return;
    setContextRefs(clarification.references);
    setAssistSource(clarification.source);
    continuingClarification.current = true;
    contextReset.current = false;
    setContextResetNotice(false);
  }, [
    clarification,
    contextResetNotice,
    initialWorkspaceContext,
    workspaceContext,
  ]);

  return {
    contentContext,
    setContentContext,
    contentContextTitle,
    setContentContextTitle,
    contextRefs,
    setContextRefs,
    contextRefsRef,
    assistSource,
    setAssistSource,
    workspaceContext,
    setWorkspaceContext,
    contextResetNotice,
    setContextResetNotice,
    draftEdited,
    continuingClarification,
    handledClarification,
    clarification,
    contextReset,
    contextGeneration,
    contextWarning,
    contextAccessWarning,
    preserveDraftForAccess,
    restoreWorkspaceContext,
    selectPreviewContext,
    editWorkspaceDiscussion,
    editAgentMessage,
    editFailedMention,
    removeContextReference,
  };
}

export type ChatDraftContext = ReturnType<typeof useChatDraftReferences>;
