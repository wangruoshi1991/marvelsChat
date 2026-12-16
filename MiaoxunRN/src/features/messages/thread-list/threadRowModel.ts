import type { AgentIdentityDTO, AvatarConfigDTO } from '../../../models/api';
import type { Language } from '../../../models/language';
import { buildApiUrl } from '../../../services/api/http';
import { displayText, textFor } from '../../../shared/i18n';
import type { ChatThread } from '../../session';
import { isCompleteAgentIdentity } from '../agentIdentity';
import { agentReplyPresentation } from '../agentReplyPresentation';
import { messageTextPreview } from '../messageTextPresentation';

export type ThreadRowCapabilities = {
  manage: boolean;
  mention: boolean;
  announcement: boolean;
};

type ThreadRowAction =
  | 'open'
  | 'mention'
  | 'announcement'
  | 'pin'
  | 'unread'
  | 'more';

export type ThreadRowModel = Readonly<{
  stableId: string;
  title: string;
  accessibilityTitle: string;
  preview: string;
  unread: number;
  unreadLabel: number | '99+';
  manualUnread: boolean;
  pinned: boolean;
  muted: boolean;
  mention: boolean;
  announcement: boolean;
  avatarKey: string;
  avatarUrl?: string;
  agentId: string | null;
  identity: AgentIdentityDTO | null;
  avatarText: string;
  avatarConfig: AvatarConfigDTO | undefined;
  timestamp: string | null;
  allowedActions: readonly ThreadRowAction[];
}>;

const titleLimit = 80;

function compactTitle(title: string) {
  if (title.length <= titleLimit) return title;
  const characters = Array.from(title);
  return characters.length > titleLimit
    ? characters.slice(0, titleLimit - 1).join('') + '…'
    : title;
}

function rowPreview(thread: ChatThread, language: Language) {
  const latest = thread.messages[thread.messages.length - 1];
  // Only format the matching Agent reply. The server preview can be newer
  // than the loaded history window, or reflect a recall or deletion.
  const content =
    latest?.senderType === 'agent' &&
    !latest.deletedAt &&
    !latest.recalledAt &&
    latest.content === thread.lastContent
      ? messageTextPreview(
          agentReplyPresentation(latest, thread.agentId, language),
        )
      : thread.lastContent;
  return (
    displayText(language, content) ||
    textFor(language, '暂无消息', 'No messages yet')
  );
}

export function toThreadRowModel(
  thread: ChatThread,
  language: Language,
  identity: AgentIdentityDTO | null | undefined,
  capabilities: ThreadRowCapabilities,
): ThreadRowModel {
  const accessibilityTitle = displayText(language, thread.title);
  const unread = Math.max(0, thread.unreadCount);
  const agentId = thread.agentId ?? null;
  const agentIdentity = agentId ? identity ?? null : null;
  const group = thread.kind === 'group';
  const mention = group && (thread.unreadMentionCount ?? 0) > 0;
  const announcement = Boolean(
    group &&
      thread.groupId &&
      thread.groupMembershipStatus === 'active' &&
      thread.groupAnnouncementUnread,
  );
  const allowedActions: ThreadRowAction[] = ['open'];
  if (mention && thread.groupId && !agentId && capabilities.mention)
    allowedActions.push('mention');
  if (announcement && capabilities.announcement)
    allowedActions.push('announcement');
  if (
    capabilities.manage &&
    !agentId &&
    ((thread.kind === 'direct' && thread.peerUserId) ||
      (group && thread.groupId))
  )
    allowedActions.push('pin', 'unread', 'more');

  return {
    stableId: thread.id,
    title: compactTitle(accessibilityTitle),
    accessibilityTitle,
    preview: rowPreview(thread, language),
    unread,
    unreadLabel: unread > 99 ? '99+' : unread,
    manualUnread: thread.manualUnread === true,
    pinned: thread.pinned,
    muted: thread.muted === true,
    mention,
    announcement,
    avatarKey: agentId
      ? JSON.stringify(['agent', agentId, agentIdentity])
      : JSON.stringify(['user', thread.avatarText, thread.avatarConfig]),
    avatarUrl:
      agentIdentity?.avatarKind === 'agent-image' &&
      isCompleteAgentIdentity(agentIdentity)
        ? buildApiUrl(agentIdentity.avatar.url)
        : undefined,
    agentId,
    identity: agentIdentity,
    avatarText: thread.avatarText,
    avatarConfig: thread.avatarConfig ?? undefined,
    timestamp: thread.lastMessageAt ?? null,
    allowedActions,
  };
}

export function sameThreadRow(a: ThreadRowModel, b: ThreadRowModel): boolean {
  return (
    a === b ||
    (a.stableId === b.stableId &&
      a.title === b.title &&
      a.accessibilityTitle === b.accessibilityTitle &&
      a.preview === b.preview &&
      a.unread === b.unread &&
      a.unreadLabel === b.unreadLabel &&
      a.manualUnread === b.manualUnread &&
      a.pinned === b.pinned &&
      a.muted === b.muted &&
      a.mention === b.mention &&
      a.announcement === b.announcement &&
      a.avatarKey === b.avatarKey &&
      a.avatarUrl === b.avatarUrl &&
      a.timestamp === b.timestamp &&
      a.allowedActions.length === b.allowedActions.length &&
      a.allowedActions.every(
        (action, index) => action === b.allowedActions[index],
      ))
  );
}
