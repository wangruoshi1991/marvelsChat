import type { AIContextReference } from '../../models/aiTask';
import type { AssistMessageSource } from '../assist/assistMessageSource';
import {
  AlbumAssistantOutcome,
  ChatAttachmentDTO,
  GroupMentionInput,
  MessageStickerDTO,
  RelationshipProfileDTO,
  ThreadDTO,
} from '../../models/api';

export type { Language } from '../../models/language';

export type ChatMessage = {
  id: string;
  threadId: string;
  unreadSequence?: number;
  historyRevision?: number;
  threadPreferencesRevision?: number;
  senderType: string;
  senderName: string;
  content: string;
  metadata?: Record<string, unknown> & {
    attachments?: ChatAttachmentDTO[];
    attachmentIds?: string[];
    sticker?: MessageStickerDTO;
    forwarded?: true;
    groupMentions?: GroupMentionInput[];
    mentionedCurrentUser?: true;
    groupModeratedRecall?: true;
    contentPreview?: import('../../models/chatContentPreview').ContentPreviewRef;
    contentPreviewContext?: import('../../models/chatContentPreview').ContentPreviewContext;
    contextRefs?: AIContextReference[];
    assistSource?: AssistMessageSource;
    agentWorkspace?: { id: string };
    albumAssistant?: { outcome: AlbumAssistantOutcome };
    albumChangePreview?: import('../../models/albumChangePreview').AlbumChangePreviewRef;
    agentDispatch?: {
      version: 1;
      kind:
        | 'reply'
        | 'clarify'
        | 'workspace'
        | 'content_preview'
        | 'album_rename_preview'
        | 'album_move_photo_preview'
        | 'album_append_tags_preview';
      contextResetReason?: 'agent_updated';
    };
    agentClarification?: {
      agentVersion?: string;
      contextRefs: AIContextReference[];
      source: { currentPage: string };
    };
    agentContextReset?: boolean;
    contributionDiscussion?: { state: 'available' | 'failed' };
    workspaceContext?: import('../../models/workspaceContext').WorkspaceDiscussionContext;
    butlerClarification?: {
      contextRefs: AIContextReference[];
      source: { currentPage: string };
    };
    butlerContextReset?: boolean;
  };
  clientMessageId?: string | null;
  deletedAt?: string | null;
  recalledAt?: string | null;
  createdAt?: string | null;
  timelineCreatedAt?: string;
  localStatus?: 'sending' | 'failed';
  localFailure?: { message: string; code?: string };
};

export type ChatThread = ThreadDTO & {
  messages: ChatMessage[];
  pendingMuted?: boolean;
  observedMessagePreferencesRevision?: number;
  historyRecoveryGeneration?: number;
  historyPage?: { nextCursor: string | null; historyRevision: number };
  historyCorrections?: ReadonlyMap<string, ChatMessage>;
};

export type RelationshipsState = {
  following: RelationshipProfileDTO[];
  followers: RelationshipProfileDTO[];
  friends: RelationshipProfileDTO[];
};

export type RealtimeStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';
export type RestoreStatus =
  | 'checking'
  | 'authenticated'
  | 'signedOut'
  | 'networkError';
