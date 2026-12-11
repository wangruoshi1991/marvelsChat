import {
  BootstrapDTO,
  GroupMembershipStatus,
  MessageDTO,
  ThreadDTO,
} from '../../models/api';
import { ChatMessage, ChatThread, RelationshipsState } from './sessionTypes';

export const mapMessage = (message: MessageDTO): ChatMessage => ({
  id: message.id,
  threadId: message.threadId,
  unreadSequence: message.unreadSequence,
  historyRevision: message.historyRevision,
  threadPreferencesRevision: message.threadPreferencesRevision,
  senderType: message.senderType,
  senderName: message.senderName,
  content: message.content,
  metadata: message.metadata,
  clientMessageId: message.clientMessageId,
  deletedAt: message.deletedAt,
  recalledAt: message.recalledAt,
  createdAt: message.createdAt,
  timelineCreatedAt: message.timelineCreatedAt,
});

export const buildThreads = (bootstrap: BootstrapDTO): ChatThread[] =>
  buildThreadsFromSync(bootstrap.threads, bootstrap.messagesByThread);

export const applyPresenceToRelationships = (
  current: RelationshipsState,
  userId: string,
  presenceStatus: 'online' | 'offline',
) => ({
  following: current.following.map(item =>
    item.user.id === userId
      ? { ...item, user: { ...item.user, presenceStatus } }
      : item,
  ),
  followers: current.followers.map(item =>
    item.user.id === userId
      ? { ...item, user: { ...item.user, presenceStatus } }
      : item,
  ),
  friends: current.friends.map(item =>
    item.user.id === userId
      ? { ...item, user: { ...item.user, presenceStatus } }
      : item,
  ),
});

function quoteSnapshot(message: ChatMessage) {
  const reply = message.metadata?.replyTo;
  return reply && typeof reply === 'object' && !Array.isArray(reply)
    ? (reply as { messageId?: string; recalledAt?: string; unavailable?: true })
    : undefined;
}

function mergeMessageSnapshots(previous: ChatMessage, incoming: ChatMessage) {
  const previousAlbumOutcome = previous.metadata?.albumAssistant?.outcome;
  const albumResultAlreadyDelivered =
    previous.senderType === 'agent' &&
    incoming.senderType === 'agent' &&
    !incoming.recalledAt &&
    !incoming.deletedAt &&
    incoming.metadata?.albumAssistant?.outcome === 'pending' &&
    (previousAlbumOutcome === 'found' ||
      previousAlbumOutcome === 'empty' ||
      previousAlbumOutcome === 'error');
  const winner =
    (previous.recalledAt && !incoming.recalledAt) || albumResultAlreadyDelivered
      ? previous
      : incoming;
  const previousQuote = quoteSnapshot(previous);
  const incomingQuote = quoteSnapshot(incoming);
  // A recipient without the original message may have a quote snapshot with
  // no messageId. Redaction for this immutable quote still survives late pages.
  const preserveQuote =
    winner === incoming &&
    previousQuote &&
    incomingQuote &&
    previousQuote.messageId === incomingQuote.messageId &&
    (previousQuote.recalledAt
      ? !incomingQuote.recalledAt
      : previousQuote.unavailable &&
        !incomingQuote.recalledAt &&
        !incomingQuote.unavailable);
  return {
    ...winner,
    timelineCreatedAt: incoming.timelineCreatedAt ?? previous.timelineCreatedAt,
    metadata: preserveQuote
      ? { ...winner.metadata, replyTo: previousQuote }
      : winner.metadata,
  };
}

export function mergeMessages(
  existing: ChatMessage[],
  incoming: ChatMessage[],
) {
  const priorById = new Map(existing.map(message => [message.id, message]));
  const incomingIds = new Set(incoming.map(message => message.id));
  const acceptedClientIds = new Set(
    incoming
      .filter(message => message.clientMessageId && !message.localStatus)
      .map(
        message =>
          `${message.threadId}:${message.senderType}:${message.clientMessageId}`,
      ),
  );
  return [
    ...existing.filter(
      message =>
        !incomingIds.has(message.id) &&
        !(
          message.localStatus &&
          message.clientMessageId &&
          acceptedClientIds.has(
            `${message.threadId}:${message.senderType}:${message.clientMessageId}`,
          )
        ),
    ),
    ...incoming.map(message => {
      const prior = priorById.get(message.id);
      return prior ? mergeMessageSnapshots(prior, message) : message;
    }),
  ].sort(compareChatMessages);
}

export function applyHistoryCorrections(
  messages: ChatMessage[],
  corrections: ReadonlyMap<string, ChatMessage> | undefined,
) {
  if (!corrections?.size) return messages;
  return messages.map(message => {
    const correction = corrections.get(message.id);
    return correction &&
      (correction.historyRevision ?? 0) === (message.historyRevision ?? 0)
      ? mergeMessageSnapshots(message, correction)
      : message;
  });
}

export function rememberHistoryCorrections(
  thread: ChatThread,
  updates: ChatMessage[],
) {
  const current = currentHistory(updates, thread.historyRevision ?? 0).filter(
    message => (message.historyRevision ?? 0) === (thread.historyRevision ?? 0),
  );
  if (!current.length) return thread;
  const corrections = new Map(thread.historyCorrections);
  const loadedIds = new Set(thread.messages.map(message => message.id));
  for (const update of current) {
    const previous = corrections.get(update.id);
    corrections.set(
      update.id,
      previous ? mergeMessageSnapshots(previous, update) : update,
    );
  }
  const loaded = current
    .filter(message => loadedIds.has(message.id))
    .map(message => corrections.get(message.id) ?? message);
  return {
    ...(loaded.length ? mergeThreadMessageActivity(thread, loaded) : thread),
    historyCorrections: corrections,
  };
}

function activityTime(value?: string | null) {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : -Infinity;
}

// Workspace projections also own lastContent/lastMessageAt. A message-only
// receipt may advance that activity, but must never replace a newer projection.
export function mergeThreadMessageActivity(
  thread: ChatThread,
  incoming: ChatMessage[],
): ChatThread {
  const revision = incoming.reduce(
    (latest, message) => Math.max(latest, message.historyRevision ?? 0),
    thread.historyRevision ?? 0,
  );
  const eligible = currentHistory(incoming, revision);
  if (incoming.length && !eligible.length) return thread;
  const current = observeMessagePreferences(
    advanceThreadHistory(thread, revision),
    eligible,
  );
  const messages = mergeMessages(current.messages, eligible);
  const latest = messages.reduce<ChatMessage | undefined>(
    (latestMessage, message) => {
      if (message.localStatus || activityTime(message.createdAt) === -Infinity)
        return latestMessage;
      return !latestMessage ||
        activityTime(message.createdAt) >= activityTime(latestMessage.createdAt)
        ? message
        : latestMessage;
    },
    undefined,
  );
  if (
    !latest ||
    activityTime(latest.createdAt) < activityTime(current.lastMessageAt)
  )
    return { ...current, messages };
  return {
    ...current,
    messages,
    lastMessageAt: latest.createdAt,
    lastContent:
      latest.deletedAt || latest.recalledAt
        ? ''
        : latest.metadata?.workspaceContext?.nodeId
        ? latest.senderType === 'agent'
          ? '协作讨论已回复'
          : '正在讨论协作成果'
        : latest.content,
  };
}

function currentHistory(messages: ChatMessage[], revision: number) {
  return revision
    ? messages.filter(message => (message.historyRevision ?? 0) >= revision)
    : messages;
}

function advanceThreadHistory(
  thread: ChatThread,
  revision: number,
): ChatThread {
  if (revision <= (thread.historyRevision ?? 0)) return thread;
  return {
    ...thread,
    historyRevision: revision,
    messages: currentHistory(thread.messages, revision),
    historyPage: undefined,
    historyCorrections: undefined,
    lastContent: '',
    lastMessageAt: null,
  };
}

function observeMessagePreferences(
  thread: ChatThread,
  messages: ChatMessage[],
) {
  const observed = messages.reduce(
    (latest, message) =>
      !message.localStatus && !message.deletedAt && !message.recalledAt
        ? Math.max(latest, message.threadPreferencesRevision ?? -1)
        : latest,
    thread.observedMessagePreferencesRevision ?? -1,
  );
  if (observed === (thread.observedMessagePreferencesRevision ?? -1))
    return thread;
  return {
    ...thread,
    observedMessagePreferencesRevision: observed,
    hidden:
      thread.hidden && observed > (thread.preferencesRevision ?? -1)
        ? false
        : thread.hidden,
  };
}

export function applyThreadState(
  current: ChatThread,
  incoming: Partial<ThreadDTO>,
): ChatThread {
  return {
    ...advanceThreadHistory(current, incoming.historyRevision ?? 0),
    ...mergeThreadState(current, incoming),
  };
}

export function sortThreadsByActivity(threads: ChatThread[]) {
  return [...threads].sort(
    (left, right) =>
      Number(right.pinned) - Number(left.pinned) ||
      activityTime(right.lastMessageAt) - activityTime(left.lastMessageAt) ||
      0,
  );
}

export function removeThreadMessages(
  thread: ChatThread,
  deletedIds: ReadonlySet<string>,
): ChatThread {
  const messages = thread.messages.filter(
    message => !deletedIds.has(message.id),
  );
  if (messages.length === thread.messages.length) return thread;

  const removedLastMessage = thread.messages.some(
    message =>
      deletedIds.has(message.id) && message.createdAt === thread.lastMessageAt,
  );
  if (!removedLastMessage) return { ...thread, messages };

  const latest = messages
    .filter(message => !message.localStatus && !message.deletedAt)
    .at(-1);
  return {
    ...thread,
    messages,
    lastContent: latest?.recalledAt ? '' : latest?.content ?? '',
    lastMessageAt: latest?.createdAt ?? null,
  };
}

export function compareChatMessages(left: ChatMessage, right: ChatMessage) {
  const time = (message: ChatMessage) => {
    const value = activityTime(message.createdAt);
    return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
  };
  const microseconds = (message: ChatMessage) =>
    Number(message.timelineCreatedAt?.slice(-4, -1)) || 0;
  return (
    time(left) - time(right) ||
    microseconds(left) - microseconds(right) ||
    left.id.localeCompare(right.id)
  );
}

export function isOrdinaryConversation(thread: ThreadDTO) {
  return (
    !thread.agentId &&
    ((thread.kind === 'direct' && Boolean(thread.peerUserId)) ||
      (thread.kind === 'group' && Boolean(thread.groupId)))
  );
}

export function isDisbandedGroupThread(
  thread: Pick<ThreadDTO, 'kind' | 'status'>,
): boolean {
  return thread.kind === 'group' && thread.status === '群聊已解散';
}

export function groupMembershipForThread(
  thread: Pick<ThreadDTO, 'kind' | 'status' | 'groupMembershipStatus'>,
): GroupMembershipStatus | undefined {
  if (thread.kind !== 'group') return undefined;
  if (thread.groupMembershipStatus) return thread.groupMembershipStatus;
  if (thread.status === '已退出群聊' || isDisbandedGroupThread(thread))
    return 'left';
  if (thread.status === '已被移出群聊') return 'removed';
  return 'active';
}

export function restoreOrdinaryHistory(
  existing: ChatThread[],
  restored: ChatThread[],
  generation: number,
) {
  const existingById = new Map(existing.map(thread => [thread.id, thread]));
  return restored.map(thread => {
    if (!isOrdinaryConversation(thread)) return thread;
    const restoredThread = { ...thread, historyRecoveryGeneration: generation };
    const previous = existingById.get(thread.id);
    if (
      !previous ||
      !isOrdinaryConversation(previous) ||
      (previous.historyRevision ?? 0) !== (thread.historyRevision ?? 0) ||
      (thread.kind === 'group' && groupMembershipForThread(thread) !== 'active')
    )
      return restoredThread;

    const local = previous.messages.filter(message => message.localStatus);
    return local.length
      ? { ...restoredThread, messages: mergeMessages(local, thread.messages) }
      : restoredThread;
  });
}

// A separately fetched latest window can jump past every cached row after a
// long disconnect. Consecutive pages may only extend an overlapping window.
export function latestHistoryWindow(
  thread: ChatThread,
  incoming: ChatMessage[],
) {
  const cached = thread.messages.filter(message => !message.localStatus);
  const lastIncoming = incoming.at(-1);
  if (!cached.length || !lastIncoming) return { thread, incoming };

  const firstCached = cached[0];
  const firstIncoming = incoming[0];
  if (
    incoming.some(message => message.id === firstCached.id) ||
    cached.some(message => message.id === firstIncoming.id)
  )
    return { thread, incoming };

  if (compareChatMessages(lastIncoming, firstCached) < 0)
    return { thread, incoming: [], stale: true };

  return {
    thread: {
      ...thread,
      historyPage: undefined,
      messages: thread.messages.filter(message => message.localStatus),
    },
    incoming,
  };
}

export function buildThreadsFromSync(
  threads: ThreadDTO[],
  messagesByThread: Record<string, MessageDTO[]>,
) {
  return threads.map(thread => {
    const messages = (messagesByThread[thread.id] || []).map(mapMessage);
    const base = { ...thread, messages: [] };
    if (
      messages.some(
        message =>
          (message.historyRevision ?? 0) > (thread.historyRevision ?? 0),
      )
    )
      return mergeThreadMessageActivity(base, messages);
    const eligible = currentHistory(messages, thread.historyRevision ?? 0);
    return observeMessagePreferences(
      { ...thread, messages: eligible },
      eligible,
    );
  });
}

export function mergeThreads(
  existing: ChatThread[],
  incoming: ChatThread[],
  windowedLatest = false,
) {
  if (!incoming.length) {
    return existing;
  }

  const incomingIds = new Set(incoming.map(thread => thread.id));
  const existingById = new Map(existing.map(thread => [thread.id, thread]));
  const mergedIncoming = incoming.map(thread => {
    const current = existingById.get(thread.id);
    if (!current) return thread;
    const state = applyThreadState(current, thread);
    const staleHistory =
      (thread.historyRevision ?? 0) < (state.historyRevision ?? 0);
    const eligible = applyHistoryCorrections(
      currentHistory(thread.messages, state.historyRevision ?? 0),
      state.historyCorrections,
    );
    const window =
      windowedLatest && isOrdinaryConversation(state)
        ? latestHistoryWindow(state, eligible)
        : { thread: state, incoming: eligible };
    const stalePreview =
      staleHistory ||
      (windowedLatest &&
        isOrdinaryConversation(state) &&
        activityTime(thread.lastMessageAt) < activityTime(state.lastMessageAt));
    return observeMessagePreferences(
      {
        ...thread,
        ...mergeThreadState(current, thread),
        pendingMuted: current.pendingMuted,
        historyRecoveryGeneration: current.historyRecoveryGeneration,
        historyPage: window.thread.historyPage,
        historyCorrections: state.historyCorrections,
        observedMessagePreferencesRevision:
          state.observedMessagePreferencesRevision,
        messages: mergeMessages(window.thread.messages, window.incoming),
        lastContent: stalePreview ? state.lastContent : thread.lastContent,
        lastMessageAt: stalePreview
          ? state.lastMessageAt
          : thread.lastMessageAt,
      },
      window.incoming,
    );
  });

  return sortThreadsByActivity([
    ...mergedIncoming,
    ...existing.filter(thread => !incomingIds.has(thread.id)),
  ]);
}

export function mergeThreadState(
  current: ChatThread,
  incoming: Partial<ThreadDTO>,
) {
  const { unreadSequence, readSequence } = incoming;
  const latestUnread = Math.max(
    current.unreadSequence ?? 0,
    unreadSequence ?? 0,
  );
  const latestRead = Math.max(current.readSequence ?? 0, readSequence ?? 0);
  const hasReadPosition =
    current.unreadSequence !== undefined || unreadSequence !== undefined;
  const hasLaterPreferences =
    (current.preferencesRevision ?? -1) > (incoming.preferencesRevision ?? -1);
  const hasIncomingMentionCount =
    typeof incoming.unreadMentionCount === 'number' &&
    Number.isSafeInteger(incoming.unreadMentionCount) &&
    incoming.unreadMentionCount >= 0;
  const useIncomingMentionCount =
    hasIncomingMentionCount &&
    (current.unreadMentionsUpdatedAt
      ? Boolean(
          incoming.unreadMentionsUpdatedAt &&
            incoming.unreadMentionsUpdatedAt >= current.unreadMentionsUpdatedAt,
        )
      : (incoming.unreadSequence ?? latestUnread) >= latestUnread &&
        (incoming.readSequence ?? latestRead) >= latestRead &&
        (incoming.historyRevision ?? current.historyRevision ?? 0) >=
          (current.historyRevision ?? 0));
  const unreadMentionCount =
    hasReadPosition && latestRead >= latestUnread
      ? 0
      : useIncomingMentionCount
      ? incoming.unreadMentionCount
      : current.unreadMentionCount;
  const hasIncomingBlockedUnreadCount =
    typeof incoming.blockedUnreadCount === 'number' &&
    Number.isSafeInteger(incoming.blockedUnreadCount) &&
    incoming.blockedUnreadCount >= 0;
  const useIncomingBlockedUnreadCount =
    (hasIncomingBlockedUnreadCount || typeof incoming.hidden === 'boolean') &&
    unreadSequence === latestUnread &&
    readSequence === latestRead &&
    (incoming.historyRevision ?? 0) >= (current.historyRevision ?? 0);
  const blockedUnreadCount =
    latestRead >= latestUnread
      ? 0
      : useIncomingBlockedUnreadCount
      ? hasIncomingBlockedUnreadCount
        ? incoming.blockedUnreadCount
        : 0
      : current.blockedUnreadCount;
  const hasLaterGroupManagement =
    (current.groupManagementRevision ?? -1) >
    (incoming.groupManagementRevision ?? -1);
  const currentAnnouncement = current.groupAnnouncementVersion ?? -1;
  const incomingAnnouncement = incoming.groupAnnouncementVersion ?? -1;
  const useIncomingAnnouncement =
    incomingAnnouncement >= 0 &&
    (incomingAnnouncement > currentAnnouncement ||
      (incomingAnnouncement === currentAnnouncement &&
        incoming.groupAnnouncementUnread === false));
  const preferencesRevision = hasLaterPreferences
    ? current.preferencesRevision
    : incoming.preferencesRevision;
  const hidden = hasLaterPreferences
    ? current.hidden
    : incoming.hidden ?? current.hidden;
  return {
    ...(current.kind === 'group'
      ? {
          title: hasLaterGroupManagement
            ? current.title
            : incoming.title ?? current.title,
          status:
            hasLaterGroupManagement || incoming.status === undefined
              ? current.status
              : incoming.status,
          groupManagementRevision: hasLaterGroupManagement
            ? current.groupManagementRevision
            : incoming.groupManagementRevision,
          groupAnnouncementVersion: useIncomingAnnouncement
            ? incoming.groupAnnouncementVersion
            : current.groupAnnouncementVersion,
          groupAnnouncementUnread: useIncomingAnnouncement
            ? incoming.groupAnnouncementUnread
            : current.groupAnnouncementUnread,
          unreadMentionCount,
          ...(blockedUnreadCount !== undefined && { blockedUnreadCount }),
          unreadMentionsUpdatedAt: useIncomingMentionCount
            ? incoming.unreadMentionsUpdatedAt
            : current.unreadMentionsUpdatedAt,
          groupMembershipStatus: hasLaterGroupManagement
            ? current.groupMembershipStatus
            : incoming.groupMembershipStatus ?? current.groupMembershipStatus,
          groupMutedUntil:
            hasLaterGroupManagement || incoming.groupMutedUntil === undefined
              ? current.groupMutedUntil
              : incoming.groupMutedUntil,
          groupRole: hasLaterGroupManagement
            ? current.groupRole
            : incoming.groupMembershipStatus === 'left' ||
              incoming.groupMembershipStatus === 'removed'
            ? null
            : incoming.groupRole === undefined
            ? current.groupRole
            : incoming.groupRole,
        }
      : {}),
    ...(hasReadPosition
      ? {
          unreadSequence: latestUnread,
          readSequence: latestRead,
          unreadCount: Math.max(
            0,
            latestUnread - latestRead - (blockedUnreadCount ?? 0),
          ),
        }
      : { unreadCount: incoming.unreadCount ?? current.unreadCount }),
    muted: hasLaterPreferences
      ? current.muted
      : incoming.muted ?? current.muted,
    pinned: hasLaterPreferences
      ? current.pinned
      : incoming.pinned ?? current.pinned,
    manualUnread: hasLaterPreferences
      ? current.manualUnread
      : incoming.manualUnread ?? current.manualUnread,
    hidden:
      hidden &&
      (current.observedMessagePreferencesRevision ?? -1) >
        (preferencesRevision ?? -1)
        ? false
        : hidden,
    preferencesRevision,
    historyRevision:
      current.historyRevision === undefined
        ? incoming.historyRevision
        : Math.max(current.historyRevision, incoming.historyRevision ?? 0),
  };
}
