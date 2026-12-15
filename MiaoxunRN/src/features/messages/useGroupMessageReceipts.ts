import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { GroupMessageReceiptAvailability } from '../../models/messageReceipts';
import {
  acknowledgeGroupReceipts,
  groupReceiptBatchSize,
  loadGroupMessageReceipts,
  loadGroupReceiptPreference,
  updateGroupReceiptPreference,
  type GroupMessageReceipt,
  type GroupReceiptPreference,
} from '../../services/api/groupMessageReceiptApi';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { ChatMessage, ChatThread } from '../session';

const identifier = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const refreshMs = 5000;
const readDwellMs = 350;
const seenLimit = groupReceiptBatchSize * 4;
const handledLimit = seenLimit * 2;
const emptyReceipts: Record<string, GroupMessageReceipt> = {};

function rememberHandled(handled: Set<string>, ids: string[]) {
  for (const id of ids) handled.add(id);
  for (const id of handled) {
    if (handled.size <= handledLimit) break;
    handled.delete(id);
  }
}

export function useGroupMessageReceipts({
  thread,
  messages,
  token,
  currentUserId,
  availability,
  active,
  timelineActive,
  canReadNow,
  viewportScope,
  activeMembership,
}: {
  thread: ChatThread;
  messages: ChatMessage[];
  token?: string;
  currentUserId: string;
  availability?: GroupMessageReceiptAvailability;
  active: boolean;
  timelineActive: boolean;
  canReadNow?: () => boolean;
  viewportScope: object;
  activeMembership: boolean;
}) {
  const supported = Boolean(
    availability?.version === 1 &&
      activeMembership &&
      currentUserId &&
      token &&
      thread.kind === 'group' &&
      thread.groupId &&
      !thread.agentId,
  );
  const scope = JSON.stringify([
    token,
    currentUserId,
    thread.id,
    thread.groupId,
    supported,
  ]);
  const isCurrent = useCurrentScope(scope);
  const [foreground, setForeground] = useState(
    AppState.currentState === 'active',
  );
  const enabled = supported && active && foreground;
  const canAcknowledge = enabled && timelineActive;
  const isCurrentTimeline = useCurrentScope(canAcknowledge ? scope : undefined);
  useEffect(() => {
    if (!supported) return;
    setForeground(AppState.currentState === 'active');
    const listener = AppState.addEventListener('change', state =>
      setForeground(state === 'active'),
    );
    return () => listener.remove();
  }, [supported]);

  const [preferenceState, setPreferenceState] = useState<{
    scope: string;
    preference?: GroupReceiptPreference;
    error?: boolean;
    saving?: boolean;
    loading?: boolean;
  }>();
  const preferenceView =
    preferenceState?.scope === scope ? preferenceState : undefined;
  const preference = preferenceView?.preference;
  const write = useRef<{ scope: string } | undefined>(undefined);
  const refreshPreference = useRef<(() => void) | undefined>(undefined);
  const preferenceEpoch = useRef(0);
  const acceptPreference = useCallback(
    (next: GroupReceiptPreference) => {
      setPreferenceState(current => {
        if (
          current?.scope === scope &&
          current.preference &&
          (current.preference.preferenceRevision > next.preferenceRevision ||
            (current.preference.preferenceRevision ===
              next.preferenceRevision &&
              current.preference.shareReadReceipts === next.shareReadReceipts &&
              !current.loading))
        )
          return current;
        return {
          scope,
          preference: {
            shareReadReceipts: next.shareReadReceipts,
            preferenceRevision: next.preferenceRevision,
          },
          ...(current?.scope === scope && current.saving
            ? { saving: true }
            : {}),
        };
      });
    },
    [scope],
  );

  useEffect(() => {
    if (!enabled || !token) return;
    let cancelled = false;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async (manual = false) => {
      if (cancelled || busy) return;
      if (write.current?.scope === scope) {
        timer = setTimeout(refresh, refreshMs);
        return;
      }
      busy = true;
      clearTimeout(timer);
      const epoch = preferenceEpoch.current;
      if (manual)
        setPreferenceState(current => ({
          scope,
          preference: current?.scope === scope ? current.preference : undefined,
          loading: true,
        }));
      try {
        const next = await loadGroupReceiptPreference(thread.id, token);
        if (!cancelled && isCurrent() && epoch === preferenceEpoch.current)
          acceptPreference(next);
      } catch {
        if (!cancelled && isCurrent() && epoch === preferenceEpoch.current)
          setPreferenceState({ scope, error: true });
      } finally {
        busy = false;
        if (!cancelled) timer = setTimeout(refresh, refreshMs * 2);
      }
    };
    refreshPreference.current = () => refresh(true);
    refresh();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      refreshPreference.current = undefined;
    };
  }, [acceptPreference, enabled, isCurrent, scope, thread.id, token]);

  const candidates = supported
    ? messages.filter(
        message =>
          message.threadId === thread.id &&
          identifier.test(message.id) &&
          message.senderType === 'user' &&
          typeof message.metadata?.senderUserId === 'string' &&
          Boolean(message.metadata.senderUserId) &&
          !message.localStatus &&
          !message.deletedAt &&
          !message.recalledAt,
      )
    : [];
  const incoming = candidates
    .filter(message => message.metadata?.senderUserId !== currentUserId)
    .map(message => message.id);
  const currentIncoming = useRef(incoming);
  currentIncoming.current = incoming;
  const recentIncomingKey = JSON.stringify(incoming.slice(-seenLimit));
  const outgoingKey = JSON.stringify(
    candidates
      .filter(message => message.metadata?.senderUserId === currentUserId)
      .slice(-groupReceiptBatchSize)
      .map(message => message.id),
  );

  type ReadBatch = {
    scope: string;
    revision: number;
    ids: Set<string>;
  };
  const pending = useRef<ReadBatch | undefined>(undefined);
  const handledRead = useRef<ReadBatch | undefined>(undefined);
  const handledDelivery = useRef<
    { scope: string; ids: Set<string> } | undefined
  >(undefined);
  const [ackError, setAckError] = useState<string>();
  const wakeAck = useRef<(() => void) | undefined>(undefined);
  const currentRevision = useRef<number | undefined>(undefined);
  const viewportOwner = useMemo(
    () => ({ scope, viewportScope }),
    [scope, viewportScope],
  );
  const viewport = useRef<
    { owner: typeof viewportOwner; ids: string[] } | undefined
  >(undefined);
  const wakeViewport = useRef<(() => void) | undefined>(undefined);
  const isCurrentViewport = useCurrentScope(viewportOwner);
  const readRevision =
    preference?.shareReadReceipts &&
    !preferenceView?.saving &&
    !preferenceView?.error
      ? preference.preferenceRevision
      : undefined;
  currentRevision.current = readRevision;

  const reportVisible = useCallback(
    (ids: string[], observedScope = viewportScope) => {
      if (!supported || !isCurrentViewport() || observedScope !== viewportScope)
        return;
      viewport.current = { owner: viewportOwner, ids };
      wakeViewport.current?.();
    },
    [isCurrentViewport, supported, viewportOwner, viewportScope],
  );

  useEffect(() => {
    if (!canAcknowledge || readRevision === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadlines = new Map<string, number>();
    const qualifyRead = () => {
      clearTimeout(timer);
      if (
        !isCurrentTimeline() ||
        (canReadNow && !canReadNow()) ||
        !isCurrentViewport() ||
        AppState.currentState !== 'active' ||
        currentRevision.current !== readRevision ||
        write.current?.scope === scope
      )
        return;

      const observation = viewport.current;
      const ids = observation?.owner === viewportOwner ? observation.ids : [];
      const handled =
        handledRead.current?.scope === scope &&
        handledRead.current.revision === readRevision
          ? handledRead.current.ids
          : undefined;
      const batch =
        pending.current?.scope === scope &&
        pending.current.revision === readRevision
          ? pending.current
          : { scope, revision: readRevision, ids: new Set<string>() };
      const eligible = new Set(
        ids.filter(
          id =>
            currentIncoming.current.includes(id) &&
            !handled?.has(id) &&
            !batch.ids.has(id),
        ),
      );
      for (const id of deadlines.keys())
        if (!eligible.has(id)) deadlines.delete(id);

      const now = Date.now();
      let nextDeadline = Infinity;
      let queued = false;
      for (const id of eligible) {
        const deadline = deadlines.get(id) ?? now + readDwellMs;
        if (deadline <= now) {
          deadlines.delete(id);
          if (batch.ids.size < seenLimit) {
            batch.ids.add(id);
            queued = true;
          }
        } else {
          deadlines.set(id, deadline);
          nextDeadline = Math.min(nextDeadline, deadline);
        }
      }
      if (queued) {
        pending.current = batch;
        wakeAck.current?.();
      }
      if (Number.isFinite(nextDeadline))
        timer = setTimeout(qualifyRead, nextDeadline - now);
    };
    wakeViewport.current = qualifyRead;
    qualifyRead();
    return () => {
      clearTimeout(timer);
      wakeViewport.current = undefined;
    };
  }, [
    canAcknowledge,
    canReadNow,
    isCurrentTimeline,
    isCurrentViewport,
    readRevision,
    scope,
    viewportOwner,
  ]);

  useEffect(() => {
    if (!canAcknowledge || !token) return;
    let cancelled = false;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const received =
      handledDelivery.current?.scope === scope
        ? handledDelivery.current.ids
        : new Set<string>();
    handledDelivery.current = { scope, ids: received };
    const acknowledge = async () => {
      if (
        cancelled ||
        !isCurrentTimeline() ||
        (canReadNow && !canReadNow()) ||
        busy ||
        timer ||
        AppState.currentState !== 'active'
      )
        return;
      const latest = currentIncoming.current;
      const delivered = latest
        .slice(-seenLimit)
        .filter(id => !received.has(id))
        .slice(-groupReceiptBatchSize);
      const read =
        pending.current?.scope === scope &&
        pending.current.revision === currentRevision.current &&
        write.current?.scope !== scope
          ? pending.current
          : undefined;
      if (pending.current && pending.current !== read)
        pending.current = undefined;
      if (read) {
        for (const id of read.ids)
          if (!latest.includes(id)) read.ids.delete(id);
      }
      const readIds = read ? [...read.ids].slice(0, groupReceiptBatchSize) : [];
      if (!delivered.length && !readIds.length) return;
      const epoch = preferenceEpoch.current;
      busy = true;
      try {
        const result = await acknowledgeGroupReceipts(
          thread.id,
          delivered,
          readIds,
          read?.revision,
          token,
        );
        if (cancelled || !isCurrentTimeline()) return;
        setAckError(undefined);
        rememberHandled(received, delivered.slice().reverse());
        if (epoch === preferenceEpoch.current && write.current?.scope !== scope)
          acceptPreference(result);
        if (
          read &&
          pending.current === read &&
          currentRevision.current === read.revision &&
          result.shareReadReceipts &&
          result.preferenceRevision === read.revision
        ) {
          const handled =
            handledRead.current?.scope === scope &&
            handledRead.current.revision === read.revision
              ? handledRead.current.ids
              : new Set<string>();
          rememberHandled(handled, readIds);
          handledRead.current = {
            scope,
            revision: read.revision,
            ids: handled,
          };
          for (const id of readIds) read.ids.delete(id);
        } else if (read && pending.current === read) {
          pending.current = undefined;
        }
      } catch {
        if (cancelled || !isCurrentTimeline()) return;
        setAckError(scope);
        timer = setTimeout(() => {
          timer = undefined;
          acknowledge();
        }, refreshMs);
      } finally {
        busy = false;
      }
      if (!timer) acknowledge();
    };
    wakeAck.current = acknowledge;
    acknowledge();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      wakeAck.current = undefined;
      pending.current = undefined;
    };
  }, [
    acceptPreference,
    canAcknowledge,
    canReadNow,
    isCurrentTimeline,
    scope,
    thread.id,
    token,
  ]);
  useEffect(() => {
    wakeAck.current?.();
  }, [recentIncomingKey]);

  const [snapshot, setSnapshot] = useState<{
    scope: string;
    receipts: Record<string, GroupMessageReceipt>;
    error?: boolean;
  }>();
  useEffect(() => {
    if (!canAcknowledge || !token) {
      setSnapshot(undefined);
      return;
    }
    const ids: string[] = JSON.parse(outgoingKey);
    if (!ids.length) {
      setSnapshot(undefined);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      if (AppState.currentState !== 'active') return;
      try {
        const receipts = await loadGroupMessageReceipts(thread.id, ids, token);
        if (!cancelled && isCurrentTimeline())
          setSnapshot({
            scope,
            receipts: Object.fromEntries(
              receipts.map(receipt => [receipt.messageId, receipt]),
            ),
          });
        if (!receipts.length) return;
      } catch {
        if (!cancelled && isCurrentTimeline())
          setSnapshot({ scope, receipts: {}, error: true });
      }
      if (!cancelled) timer = setTimeout(refresh, refreshMs);
    };
    refresh();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [canAcknowledge, isCurrentTimeline, outgoingKey, scope, thread.id, token]);

  const setSharing = async (shareReadReceipts: boolean) => {
    if (
      !token ||
      !enabled ||
      !isCurrent() ||
      !preference ||
      preferenceView?.loading ||
      preference.shareReadReceipts === shareReadReceipts ||
      write.current?.scope === scope
    )
      return;
    const operation = { scope };
    write.current = operation;
    preferenceEpoch.current += 1;
    pending.current = undefined;
    setPreferenceState({ scope, preference, saving: true });
    try {
      const updated = await updateGroupReceiptPreference(
        thread.id,
        shareReadReceipts,
        preference.preferenceRevision,
        token,
      );
      if (isCurrent()) setPreferenceState({ scope, preference: updated });
    } catch {
      if (isCurrent()) setPreferenceState({ scope, error: true });
    } finally {
      if (write.current === operation) write.current = undefined;
    }
  };

  return {
    supported,
    preference,
    preferenceSaving: Boolean(preferenceView?.saving),
    preferenceLoading: Boolean(preferenceView?.loading),
    preferenceError: Boolean(preferenceView?.error),
    retryPreference: () => refreshPreference.current?.(),
    setSharing,
    reportVisible,
    receipts:
      canAcknowledge && snapshot?.scope === scope
        ? snapshot.receipts
        : emptyReceipts,
    syncError:
      canAcknowledge &&
      (ackError === scope || (snapshot?.scope === scope && snapshot.error)),
  };
}
