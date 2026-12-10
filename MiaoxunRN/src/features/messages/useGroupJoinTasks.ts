import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  groupChatJoinApi,
  type GroupJoinDecision,
  type GroupJoinTaskApprovalDTO,
} from '../../services/api/groupChatJoinApi';
import { mobileQueryClient } from '../../shared/query/mobileQueryClient';
import { createMobileQueryScope } from '../../shared/query/mobileQuerySession';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { Language } from '../session/sessionTypes';
import { groupJoinTaskQueryDomain } from './groupJoinNotice';
import { groupJoinError } from './groupJoinUi';

const noRequests: GroupJoinTaskApprovalDTO[] = [];
const noBusyIds: ReadonlySet<string> = new Set();
const actionFailure = [
  '审批未获确认，请刷新后重试。',
  'The decision was not confirmed. Refresh and try again.',
] as const;

export function useGroupJoinTasks({
  token,
  language,
  approvalsEnabled,
  myRequestsEnabled,
  onDecided,
}: {
  token: string;
  language: Language;
  approvalsEnabled: boolean;
  myRequestsEnabled: boolean;
  onDecided: (decision: GroupJoinDecision) => void;
}) {
  const scope = useMemo(() => (token ? createMobileQueryScope() : 0), [token]);
  const isCurrent = useCurrentScope(scope);
  const inFlight = useMemo(() => ({ scope, ids: new Set<string>() }), [scope]);
  const [busy, setBusy] = useState<{
    scope: number;
    ids: ReadonlySet<string>;
  }>();
  const [error, setError] = useState<{
    scope: number;
    id: string;
    message: string;
  }>();
  const approvalsKey = [groupJoinTaskQueryDomain, 'approvals', scope] as const;
  const approvals = useQuery(
    {
      queryKey: approvalsKey,
      enabled: approvalsEnabled,
      queryFn: async ({ signal }) =>
        (await groupChatJoinApi.listTaskApprovals(token, signal)).requests,
      refetchOnWindowFocus: true,
      refetchInterval: approvalsEnabled ? 30_000 : false,
    },
    mobileQueryClient,
  );
  const mine = useQuery(
    {
      queryKey: [groupJoinTaskQueryDomain, 'mine', scope],
      enabled: myRequestsEnabled,
      queryFn: async ({ signal }) =>
        (await groupChatJoinApi.listMyRequests(token, signal)).requests,
      refetchOnWindowFocus: true,
    },
    mobileQueryClient,
  );
  const requests =
    approvalsEnabled && !approvals.isError
      ? approvals.data ?? noRequests
      : noRequests;

  const decide = async (
    request: GroupJoinTaskApprovalDTO,
    decision: GroupJoinDecision,
  ) => {
    if (
      !isCurrent() ||
      !requests.includes(request) ||
      inFlight.ids.has(request.id)
    )
      return;
    inFlight.ids.add(request.id);
    const publishBusy = () =>
      setBusy({ scope: inFlight.scope, ids: new Set(inFlight.ids) });
    const filter = { queryKey: approvalsKey, exact: true } as const;
    publishBusy();
    setError(current => (current?.id === request.id ? undefined : current));
    try {
      await groupChatJoinApi.decide(
        request.groupId,
        request.id,
        decision,
        token,
      );
      if (!isCurrent()) return;
      await mobileQueryClient.cancelQueries(filter);
      if (!isCurrent()) return;
      mobileQueryClient.setQueryData<GroupJoinTaskApprovalDTO[]>(
        approvalsKey,
        current => current?.filter(item => item.id !== request.id),
      );
      onDecided(decision);
    } catch (issue) {
      if (isCurrent())
        setError({
          scope,
          id: request.id,
          message: groupJoinError(language, issue, actionFailure),
        });
    } finally {
      inFlight.ids.delete(request.id);
      if (isCurrent()) {
        publishBusy();
        mobileQueryClient.invalidateQueries(filter);
      }
    }
  };

  const refresh = async () => {
    if (!isCurrent()) return;
    setError(undefined);
    await Promise.all([
      approvalsEnabled && approvals.refetch(),
      myRequestsEnabled && mine.refetch(),
    ]);
  };

  return {
    approvals: approvalsEnabled
      ? {
          requests,
          busyIds: busy?.scope === scope ? busy.ids : noBusyIds,
          listError: approvals.isError,
          onRetry: () => {
            refresh();
          },
          actionError: error?.scope === scope ? error : undefined,
          onDecide: decide,
        }
      : undefined,
    hasMyPendingRequests:
      myRequestsEnabled &&
      (mine.data?.some(request => request.status === 'pending') ?? false),
    myRequestsError: myRequestsEnabled && mine.isError,
    onRefresh: refresh,
  };
}
