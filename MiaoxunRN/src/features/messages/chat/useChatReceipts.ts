import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { FlatList } from 'react-native';
import type {
  ChatMessageReceiptAvailability,
  GroupMessageReceiptAvailability,
} from '../../../models/messageReceipts';
import type { ChatMessage, ChatThread } from '../../session';
import type { ChatTimelineItem } from '../chatTimeline';
import {
  createReceiptScope,
  type ReceiptScope,
  useReceiptVisibility,
} from '../timeline/receiptVisibility';
import { useDirectMessageReceipts } from '../useDirectMessageReceipts';
import { useGroupMessageReceipts } from '../useGroupMessageReceipts';

type ChatViewport = { viewableItems: Array<{ item: ChatTimelineItem }> };
type Placement = { listScope: string };

export function useChatReceipts({
  thread,
  messages,
  token,
  currentUserId,
  chatMessageReceipts,
  chatGroupMessageReceipts,
  receiptScope,
  receiptActive,
  isThreadSettingsOpen,
  activeMembership,
  routeFocused,
  receiptInteractive,
  liveTimeline,
  listRef,
  latestPlacement,
  placedLatest,
  isCurrentLatestPlacement,
  initialTimelineHidden,
  awaitingInitialContent,
  timelineHidden,
  onTimelineReadable,
  onReadVisibleMessages,
  onVisibleMessages,
  onMentionViewport,
}: {
  thread: ChatThread;
  messages: ChatMessage[];
  token?: string;
  currentUserId: string;
  chatMessageReceipts?: ChatMessageReceiptAvailability;
  chatGroupMessageReceipts?: GroupMessageReceiptAvailability;
  receiptScope?: ReceiptScope;
  receiptActive: boolean;
  isThreadSettingsOpen: boolean;
  activeMembership: boolean;
  routeFocused: boolean;
  receiptInteractive: boolean;
  liveTimeline: boolean;
  listRef: RefObject<FlatList<ChatTimelineItem> | null>;
  latestPlacement: Placement;
  placedLatest?: Placement;
  isCurrentLatestPlacement: () => boolean;
  initialTimelineHidden: RefObject<boolean>;
  awaitingInitialContent: boolean;
  timelineHidden: boolean;
  onTimelineReadable?: (canReadNow: () => boolean) => void;
  onReadVisibleMessages?: (readThrough: number) => void;
  onVisibleMessages?: (ids: string[]) => void;
  onMentionViewport?: (viewport: { scope: string; ids: string[] }) => void;
}) {
  const { listScope } = latestPlacement;
  const [openChatPages, setOpenChatPages] = useState(0);
  const reportChatPageVisibility = useCallback((change: 1 | -1) => {
    setOpenChatPages(current => current + change);
  }, []);
  const activeReceiptScope = useMemo(
    () => receiptScope ?? createReceiptScope(),
    [receiptScope],
  );
  const [observedPlacement, setObservedPlacement] =
    useState<typeof latestPlacement>();
  const {
    foreground: readForeground,
    canRead,
    canReadNow,
  } = useReceiptVisibility({
    scope: activeReceiptScope,
    token,
    currentUserId,
    threadId: thread.id,
    routeFocused: routeFocused && receiptActive,
    interactive: receiptInteractive && openChatPages === 0,
    positioned:
      !timelineHidden &&
      (placedLatest === latestPlacement ||
        observedPlacement === latestPlacement),
  });
  const readLiveChat = canRead && liveTimeline;
  useEffect(() => {
    if (readLiveChat && canReadNow()) onTimelineReadable?.(canReadNow);
  }, [canReadNow, onTimelineReadable, readLiveChat]);

  const visibleRead = useRef<{ scope: string; sequence: number } | undefined>(
    undefined,
  );
  const reportVisibleRead = useRef<() => void>(() => undefined);
  const groupViewportScope = useMemo(() => ({ listScope }), [listScope]);
  const reportGroupViewport = useRef<(ids: string[], scope: object) => void>(
    () => undefined,
  );
  const reportUnreadViewport = useRef<(info: ChatViewport) => void>(
    () => undefined,
  );
  const viewability = useCallback(
    ({ viewableItems }: ChatViewport) => {
      if (initialTimelineHidden.current || !isCurrentLatestPlacement()) return;
      if (viewableItems.length) setObservedPlacement(latestPlacement);
      const ids = viewableItems.flatMap(({ item }) =>
        item.kind === 'message' ? [item.message.id] : [],
      );
      onVisibleMessages?.(ids);
      visibleRead.current = {
        scope: listScope,
        sequence: viewableItems.reduce(
          (latest, { item }) =>
            item.kind === 'message' && !item.message.deletedAt
              ? Math.max(latest, item.message.unreadSequence ?? 0)
              : latest,
          0,
        ),
      };
      reportVisibleRead.current();
      onMentionViewport?.({ scope: listScope, ids });
    },
    [
      initialTimelineHidden,
      onVisibleMessages,
      onMentionViewport,
      listScope,
      latestPlacement,
      isCurrentLatestPlacement,
    ],
  );
  reportUnreadViewport.current = viewability;
  const visibleReadConfig = useRef({
    minimumViewTime: 120,
    itemVisiblePercentThreshold: 1,
    waitForInteraction: true,
  }).current;
  const groupViewability = useMemo(
    () => [
      {
        viewabilityConfig: visibleReadConfig,
        onViewableItemsChanged: (info: ChatViewport) =>
          reportUnreadViewport.current(info),
      },
      {
        // Report entries and exits immediately. The receipt hook times dwell
        // after consent. Entire short messages and half-viewport tall ones qualify.
        viewabilityConfig: {
          viewAreaCoveragePercentThreshold: 50,
          waitForInteraction: true,
        },
        onViewableItemsChanged: ({ viewableItems }: ChatViewport) => {
          if (initialTimelineHidden.current) return;
          reportGroupViewport.current(
            viewableItems.flatMap(({ item }) =>
              item.kind === 'message' ? [item.message.id] : [],
            ),
            groupViewportScope,
          );
        },
      },
    ],
    [groupViewportScope, initialTimelineHidden, visibleReadConfig],
  );

  reportVisibleRead.current = () => {
    const visible = visibleRead.current;
    if (
      readLiveChat &&
      canReadNow() &&
      visible?.scope === listScope &&
      visible.sequence > (thread.readSequence ?? 0)
    )
      onReadVisibleMessages?.(visible.sequence);
  };
  useEffect(() => {
    if (readLiveChat) reportVisibleRead.current();
  }, [readLiveChat, listScope]);
  const groupReceipts = useGroupMessageReceipts({
    thread,
    messages,
    token,
    currentUserId,
    availability: chatGroupMessageReceipts,
    active: receiptActive || isThreadSettingsOpen,
    timelineActive: readLiveChat,
    canReadNow,
    viewportScope: groupViewportScope,
    activeMembership,
  });
  reportGroupViewport.current = groupReceipts.reportVisible;
  useEffect(() => {
    if (!awaitingInitialContent) listRef.current?.recordInteraction();
  }, [awaitingInitialContent, groupReceipts.supported, listRef, listScope]);
  const deliveryReceipts = useDirectMessageReceipts({
    thread,
    token,
    currentUserId,
    availability: chatMessageReceipts,
    active: receiptActive,
  });

  return {
    openChatPages,
    reportChatPageVisibility,
    setObservedPlacement,
    readForeground,
    canRead,
    canReadNow,
    viewability,
    visibleReadConfig,
    groupViewability,
    groupReceipts,
    deliveryReceipts,
  };
}
