import type { SharedValue } from 'react-native-reanimated';
import type { AgentDTO } from '../../../models/api';
import type { AITaskDTO } from '../../../models/aiTask';
import type { AgentWorkspace } from '../../../models/agentWorkspace';
import type { Language } from '../../../models/language';
import type { UIPreferences } from '../../../models/uiPreferences';
import type { SecondFloorPullPreview } from '../../../shared/gestures/secondFloorGesture';
import type { ThemeColors } from '../../../shared/theme';
import type {
  ChatThread,
  ThreadListSource,
  useMiaoxunSession,
} from '../../session';
import type { ConversationManagement } from '../ConversationActionsSheet';
import type { GroupJoinTasks } from '../GroupJoinTaskNotices';
import type { MessageTab, UserAvatarRenderer } from '../messageTypes';

export type ThreadListScreenProps = {
  token?: string;
  active?: boolean;
  palette: ThemeColors;
  language: Language;
  threadList: ThreadListSource;
  agents: AgentDTO[];
  notices: ReturnType<typeof useMiaoxunSession>['notices'];
  chatSyncFailed?: boolean;
  onRetryChatSync?: () => Promise<void>;
  unreadNoticeCount: number;
  selectedMessageTab: MessageTab;
  renderUserAvatar: UserAvatarRenderer;
  onOpenThread: (thread: ChatThread) => void;
  onOpenUnreadMention?: (thread: ChatThread) => void;
  onOpenGroupAnnouncement?: (thread: ChatThread) => void;
  onManageConversation?: ConversationManagement;
  onOpenMessageActions: (
    anchorTop?: number,
    pullHintVisible?: boolean,
    restoreFocus?: () => void,
  ) => void;
  messageActionsOpen?: boolean;
  onOpenSearch: () => void;
  onSelectMessageTab: (tab: MessageTab) => void;
  onMarkNotificationRead: (id: string) => Promise<void>;
  onAcceptFriendRequest: (id: string) => Promise<void>;
  onRejectFriendRequest: (id: string) => Promise<void>;
  onOpenSecondFloor?: () => void;
  secondFloorProgress?: SharedValue<number>;
  secondFloorViewport?: { width: number; height: number };
  onSecondFloorPreviewChange?: (preview: SecondFloorPullPreview | null) => void;
  onOpenTask?: (task: AITaskDTO) => void;
  onOpenWorkspace?: (workspace: AgentWorkspace) => void;
  onOpenAgentParticipant?: (
    workspace: AgentWorkspace,
    step: AgentWorkspace['steps'][number],
  ) => void;
  groupJoinTasks?: GroupJoinTasks;
  uiPreferences?: UIPreferences;
};
