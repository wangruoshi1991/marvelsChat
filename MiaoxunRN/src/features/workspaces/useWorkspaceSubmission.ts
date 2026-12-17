import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  WorkspaceContinuationDraft,
  WorkspaceContextSelector,
  isWorkspaceContextSelector,
  sameWorkspaceContext,
  workspaceContextSelector,
} from '../../models/workspaceContext';
import {
  AgentWorkspace,
  WorkspaceOperation,
  WorkspaceContinuationAttempt,
  workspaceReviewKey,
} from '../../models/agentWorkspace';
import { agentWorkspaceApi } from '../../services/api/agentWorkspaceApi';
import { workspaceContinuationStore } from '../../services/workspaceContinuationStore';
import { MiaoxunApiError } from '../../services/api/http';
import { createIdempotencyKey } from '../../shared/createIdempotencyKey';

// These contract-5 errors are emitted only after no permanent receipt exists.
// ACCESS_REVOKED is intentionally excluded: accepted replays also check account access.
const definiteContinuationRejections = new Set([
  'WORKSPACE_REVISION_CONFLICT',
  'WORKSPACE_SOURCES_CHANGED',
  'WORKSPACE_CONTINUATION_UNAVAILABLE',
  'WORKSPACE_AGENT_CHANGED',
  'WORKSPACE_MEDIA_CHANGED',
  'AI_CONTEXT_CHANGED',
]);

type Options = {
  token: string;
  userId: string;
  workspaceId: string;
  workspace: AgentWorkspace | null;
  current: RefObject<AgentWorkspace | null>;
  alive: RefObject<boolean>;
  foregroundRef: RefObject<boolean>;
  foreground: boolean;
  pending: RefObject<boolean>;
  sequence: RefObject<number>;
  reviewed: string;
  setReviewed: (key: string) => void;
  setDecisionError: (error: string) => void;
  accept: (next: AgentWorkspace) => void;
  refresh: () => void;
  initialContinuationDraft?: WorkspaceContinuationDraft;
  onContinuationDraftConsumed?: () => void;
};

export function useWorkspaceSubmission({
  token,
  userId,
  workspaceId,
  workspace,
  current,
  alive,
  foregroundRef,
  foreground,
  pending,
  sequence,
  reviewed,
  setReviewed,
  setDecisionError,
  accept,
  refresh,
  initialContinuationDraft,
  onContinuationDraftConsumed,
}: Options) {
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState('');
  const [continuationOpen, setContinuationOpen] = useState(false);
  const [continuation, setContinuation] = useState('');
  const [continuationBase, setContinuationBase] =
    useState<WorkspaceContextSelector | null>(null);
  const consumedDraft = useRef<string | null>(null);
  const [continuationUnknown, setContinuationUnknown] = useState(false);
  const [continuationAccessIssue, setContinuationAccessIssue] = useState(false);
  const [continuationConflictRevision, setContinuationConflictRevision] =
    useState<number | null>(null);
  const continuationAttempt = useRef<WorkspaceContinuationAttempt | null>(null);
  const continuationReceipt = useRef<
    | { kind: 'accepted'; workspace: AgentWorkspace }
    | { kind: 'rejected'; message: string; revision: number | null }
    | null
  >(null);
  const [continuationStorage, setContinuationStorage] = useState<
    'loading' | 'ready' | 'failed'
  >('loading');
  const [continuationStorageError, setContinuationStorageError] = useState('');
  const [continuationRestoreVersion, setContinuationRestoreVersion] =
    useState(0);

  useEffect(() => {
    let active = true;
    setContinuationStorage('loading');
    setContinuationStorageError('');
    workspaceContinuationStore.read(userId, workspaceId).then(
      saved => {
        if (!active || !alive.current) return;
        continuationAttempt.current = saved;
        setContinuationUnknown(Boolean(saved));
        setContinuationStorage('ready');
      },
      issue => {
        if (!active || !alive.current) return;
        setContinuationStorage('failed');
        setContinuationStorageError(
          issue instanceof Error ? issue.message : '无法读取修改提交记录。',
        );
      },
    );
    return () => {
      active = false;
    };
  }, [userId, workspaceId, continuationRestoreVersion, alive]);
  const acceptIncomingDraft = useCallback(() => {
    if (
      !initialContinuationDraft ||
      consumedDraft.current === initialContinuationDraft.draftId ||
      !current.current ||
      continuationStorage !== 'ready' ||
      continuationUnknown ||
      !foregroundRef.current ||
      pending.current
    )
      return;
    if (
      !isWorkspaceContextSelector(initialContinuationDraft) ||
      initialContinuationDraft.id !== workspaceId ||
      typeof initialContinuationDraft.draftId !== 'string' ||
      !initialContinuationDraft.draftId ||
      typeof initialContinuationDraft.text !== 'string' ||
      !initialContinuationDraft.text.trim() ||
      initialContinuationDraft.text.length > 2000
    ) {
      setDecisionError('带入的修改草稿无效，请返回管家重新编辑。');
      return;
    }
    consumedDraft.current = initialContinuationDraft.draftId;
    setContinuation(initialContinuationDraft.text);
    setContinuationBase(workspaceContextSelector(initialContinuationDraft));
    setContinuationOpen(true);
    onContinuationDraftConsumed?.();
  }, [
    initialContinuationDraft,
    workspaceId,
    continuationStorage,
    continuationUnknown,
    onContinuationDraftConsumed,
    current,
    foregroundRef,
    pending,
    setDecisionError,
  ]);
  useEffect(() => {
    if (!continuationOpen && !continuation.trim() && workspace && foreground)
      acceptIncomingDraft();
  }, [
    acceptIncomingDraft,
    continuation,
    continuationOpen,
    workspace,
    foreground,
  ]);

  useEffect(() => {
    setReply('');
  }, [workspace?.question, workspace?.status]);
  const decide = async (operation: Exclude<WorkspaceOperation, 'continue'>) => {
    const shown = current.current;
    if (
      !shown ||
      !alive.current ||
      !foregroundRef.current ||
      pending.current ||
      !shown.allowedActions.includes(operation)
    )
      return;
    if (operation === 'confirm' && reviewed !== workspaceReviewKey(shown))
      return;
    if (operation === 'reply' && !reply.trim()) return;
    pending.current = true;
    sequence.current += 1;
    setBusy(true);
    setDecisionError('');
    try {
      const updated = await agentWorkspaceApi.decide(
        token,
        shown,
        operation,
        operation === 'reply' ? reply.trim() : undefined,
      );
      if (!alive.current || !foregroundRef.current) return;
      accept(updated);
      setReviewed('');
      if (operation === 'reply') setReply('');
    } catch (issue) {
      if (alive.current && foregroundRef.current) {
        setReviewed('');
        setDecisionError(
          issue instanceof Error
            ? `${issue.message} 请刷新确认当前进展后再操作。`
            : '操作结果尚未确认，请刷新协作进展。',
        );
      }
    } finally {
      pending.current = false;
      if (alive.current) {
        setBusy(false);
        refresh();
      }
    }
  };
  const finishContinuation = async (attempt: WorkspaceContinuationAttempt) => {
    const receipt = continuationReceipt.current;
    if (!receipt) return;
    await workspaceContinuationStore.clear(
      userId,
      attempt.workspaceId,
      attempt.idempotencyKey,
    );
    if (!alive.current) return;
    continuationAttempt.current = null;
    continuationReceipt.current = null;
    setContinuationUnknown(false);
    setContinuationAccessIssue(false);
    setReviewed('');
    if (receipt.kind === 'accepted') {
      setContinuation('');
      setContinuationBase(null);
      setContinuationOpen(false);
      setContinuationConflictRevision(null);
      if (foregroundRef.current) accept(receipt.workspace);
    } else {
      setContinuation(attempt.text);
      setContinuationBase({
        id: attempt.workspaceId,
        revision: attempt.revision,
        currentRound: attempt.currentRound,
      });
      setContinuationOpen(true);
      setContinuationConflictRevision(receipt.revision);
      setDecisionError(
        `本次修改未执行。${receipt.message} 修改要求已保留。${
          receipt.revision === null
            ? '请检查来源或准备新任务。'
            : '请刷新并核对当前成果后再提交。'
        }`,
      );
    }
  };
  const continueWorkspace = async (recover = false) => {
    if (
      !alive.current ||
      !foregroundRef.current ||
      pending.current ||
      continuationStorage !== 'ready'
    )
      return;
    const shown = current.current;
    if (
      !recover &&
      (!shown ||
        !shown.allowedActions.includes('continue') ||
        continuationUnknown ||
        !continuation.trim() ||
        (continuationBase && !sameWorkspaceContext(continuationBase, shown)) ||
        continuationConflictRevision === shown.revision)
    )
      return;
    if (recover && (!continuationUnknown || !continuationAttempt.current))
      return;
    const attempt: WorkspaceContinuationAttempt = recover
      ? continuationAttempt.current!
      : {
          workspaceId: workspaceId,
          revision: shown!.revision,
          currentRound: shown!.currentRound,
          text: continuation.trim(),
          idempotencyKey: createIdempotencyKey(),
        };
    pending.current = true;
    sequence.current += 1;
    setBusy(true);
    setDecisionError('');
    try {
      if (!recover) {
        try {
          await workspaceContinuationStore.save(userId, attempt);
        } catch (issue) {
          if (alive.current) {
            setContinuationStorage('failed');
            setContinuationStorageError(
              issue instanceof Error
                ? issue.message
                : '无法保存修改提交记录，尚未发送请求。',
            );
          }
          return;
        }
        if (!alive.current) return;
        continuationAttempt.current = attempt;
        setContinuationUnknown(true);
      }
      // Saving may finish after leaving the foreground. Keep the request for
      // explicit recovery; do not start execution from a background callback.
      if (!foregroundRef.current) return;
      if (!continuationReceipt.current) {
        const updated = recover
          ? await agentWorkspaceApi.recoverContinuation(token, attempt)
          : await agentWorkspaceApi.decide(
              token,
              shown!,
              'continue',
              attempt.text,
              attempt.idempotencyKey,
            );
        if (!alive.current) return;
        continuationReceipt.current = { kind: 'accepted', workspace: updated };
      }
      await finishContinuation(attempt);
    } catch (issue) {
      if (!alive.current) return;
      if (
        !continuationReceipt.current &&
        issue instanceof MiaoxunApiError &&
        issue.status === 409 &&
        definiteContinuationRejections.has(issue.code || '') &&
        !issue.isNetworkError &&
        !issue.isTimeout
      ) {
        // The server checks the exact stored key before these validations;
        // these codes therefore prove the pending request was not accepted.
        continuationReceipt.current = {
          kind: 'rejected',
          message: issue.message,
          revision:
            issue.code === 'WORKSPACE_REVISION_CONFLICT'
              ? attempt.revision
              : null,
        };
        try {
          await finishContinuation(attempt);
        } catch (storageIssue) {
          if (alive.current)
            setDecisionError(
              storageIssue instanceof Error
                ? storageIssue.message
                : '无法清理已确认的修改记录，请重试核对。',
            );
        }
      } else {
        if (issue instanceof MiaoxunApiError && issue.status === 403)
          setContinuationAccessIssue(true);
        setDecisionError(
          continuationReceipt.current
            ? `${
                issue instanceof Error ? issue.message : '无法清理修改记录。'
              } 请重试核对，清理完成前不会开始新的修改。`
            : `${
                issue instanceof Error ? `${issue.message} ` : ''
              }修改请求的结果尚未确认。请先核对本次提交，不要重复开始修改。`,
        );
      }
    } finally {
      pending.current = false;
      if (alive.current) {
        setBusy(false);
        refresh();
      }
    }
  };

  const acceptCurrentResult = () => {
    const latest = current.current;
    if (
      !latest ||
      pending.current ||
      !foregroundRef.current ||
      continuationUnknown ||
      continuationStorage !== 'ready' ||
      !latest.allowedActions.includes('continue')
    )
      return;
    setContinuationBase(workspaceContextSelector(latest));
    setContinuationConflictRevision(null);
  };
  const editContinuation = (value: string) => {
    if (pending.current || continuationUnknown) return;
    setContinuation(value);
  };
  const openContinuation = () => {
    setDecisionError('');
    setContinuationOpen(true);
  };

  return {
    busy,
    reply,
    setReply,
    decide,
    continuation,
    continuationOpen,
    continuationBase,
    continuationConflictRevision,
    continuationUnknown,
    continuationAccessIssue,
    continuationStorage,
    continuationStorageError,
    pendingAttempt: continuationAttempt.current,
    incomingDraft:
      initialContinuationDraft?.draftId !== consumedDraft.current
        ? initialContinuationDraft
        : undefined,
    retryStorage: () => setContinuationRestoreVersion(value => value + 1),
    acceptIncomingDraft,
    acceptCurrentResult,
    editContinuation,
    openContinuation,
    continueWorkspace,
  };
}

export type WorkspaceSubmissionState = ReturnType<
  typeof useWorkspaceSubmission
>;
