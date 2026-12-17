import type { MergedForwardEntry } from '../ChatMergedForward';
import type { OpenContextReference } from '../../ai';
import type { AIContextReference } from '../../../models/aiTask';
import type React from 'react';
import type { AgentDTO, AvatarConfigDTO } from '../../../models/api';
import type { AgentWorkspace } from '../../../models/agentWorkspace';
import type {
  WorkspaceContinuationDraft,
  WorkspaceDiscussionContext,
} from '../../../models/workspaceContext';
import type { ThemeColors } from '../../../shared/theme';
import type { AIAssistPoint } from '../../assist';
import type { ChatMessage, ChatThread } from '../../session';
import type { Language } from '../../../models/language';
import type { UserAvatarRenderer } from '../messageTypes';
import type {
  ChatMessageAttachments,
  ChatMessageAttachmentsHandle,
  ChatMessageAttachmentAction,
} from '../ChatMessageAttachments';
import type { MeasureMessageMenuSource } from '../messageMenuGeometry';
import type { GroupMessageReceipt } from '../../../services/api/groupMessageReceiptApi';

export type ChatMessageItemProps = {
  token?: string;
  deliveryStatus?: 'accepted' | 'delivered';
  groupReceipt?: GroupMessageReceipt;
  item: ChatMessage;
  previousMessage: ChatMessage | null;
  palette: ThemeColors;
  reduceMotion?: boolean;
  language: Language;
  currentUserId: string;
  currentUserName: string;
  currentUserAvatarConfig?: AvatarConfigDTO;
  thread: ChatThread;
  agents: AgentDTO[];
  isDarkPalette: boolean;
  renderUserAvatar: UserAvatarRenderer;
  onOpenMessageMenu: (
    item: ChatMessage,
    isMine: boolean,
    point: AIAssistPoint,
    messageFrame: { x: number; y: number; width: number; height: number },
    attachmentId?: string,
    measureSource?: MeasureMessageMenuSource,
  ) => void;
  onOpenReplyMessage?: (messageId: string) => void;
  onOpenMergedForward?: (entry: MergedForwardEntry) => void;
  isReplySourceDeleted?: (messageId: string) => boolean;
  onRetrySend: (message: ChatMessage) => void;
  onEditFailedMention?: (message: ChatMessage) => void;
  onOpenAgentAccess?: () => void;
  onOpenContextReference?: OpenContextReference;
  onSelectAlbumResultPhoto?: (reference: AIContextReference) => void;
  albumResultPreviewActive?: boolean;
  onOpenWorkspace?: (
    workspace: AgentWorkspace,
    draft?: WorkspaceContinuationDraft,
  ) => void;
  onRestoreWorkspaceContext?: (context: WorkspaceDiscussionContext) => void;
  onEditWorkspaceDiscussion?: (message: ChatMessage) => void;
  onEditAgentMessage?: (message: ChatMessage) => void;
  onActionMessage: (message: string) => void;
  attachmentAction?: ChatMessageAttachmentAction;
  onOpenConversationImage?: React.ComponentProps<
    typeof ChatMessageAttachments
  >['onOpenConversationImage'];
  onAttachmentActionConsumed?: (action: ChatMessageAttachmentAction) => void;
  attachmentRef?: React.Ref<ChatMessageAttachmentsHandle>;
  onConfirmUIPreferences?: (
    id: string,
    baseRevision: number,
  ) => Promise<unknown>;
  contentPreviewCard?: React.ReactNode;
  messageEnhancement?: React.ReactNode;
  chatImageAIEnabled?: boolean;
  focused?: boolean;
};
