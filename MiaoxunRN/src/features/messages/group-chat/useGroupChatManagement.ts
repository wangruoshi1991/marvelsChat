import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import {
  groupChatApi,
  type GroupChatDetailsDTO,
} from '../../../services/api/groupChatApi';
import { MiaoxunApiError } from '../../../services/api/http';
import { textFor } from '../../../shared/i18n';
import { useCurrentScope } from '../../../shared/useCurrentScope';

import type { Page, GroupChatProps } from './groupChatTypes';
import { groupError } from './groupChatLabels';

export function useGroupChatManagement(props: GroupChatProps) {
  const {
    token,
    groupId,
    currentUserId,
    groupRevision,
    palette,
    language,
    onBack,
    onNestedBackChange,
    onGroupChanged,
    onGroupLeft,
  } = props;
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const scope = useMemo(
    () => ({ token, groupId, currentUserId }),
    [token, groupId, currentUserId],
  );
  const isCurrent = useCurrentScope(scope);
  const [details, setDetails] = useState<GroupChatDetailsDTO>();
  const [page, setPage] = useState<Page>();
  const [loading, setLoading] = useState(true);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const latest = useRef<GroupChatDetailsDTO | undefined>(undefined);
  const expectedRevision = useRef<number | undefined>(undefined);
  expectedRevision.current = groupRevision;
  const write = useRef<object | null>(null);
  const read = useRef<object | null>(null);
  const groupChanged = useRef(onGroupChanged);
  groupChanged.current = onGroupChanged;
  const common = { palette, language };

  const project = useCallback((value: GroupChatDetailsDTO) => {
    if (value.revision < (latest.current?.revision ?? 0)) return false;
    if (value.revision < (expectedRevision.current ?? 0)) return false;
    latest.current = value;
    setDetails(value);
    return true;
  }, []);

  const load = useCallback(
    async (showError = true) => {
      if (!isCurrent()) return;
      const request = {};
      read.current = request;
      const active = () => isCurrent() && read.current === request;
      setLoading(true);
      if (showError) setError('');
      try {
        const value = await groupChatApi.details(groupId, token);
        if (active() && !project(value) && showError)
          setError(
            textFor(
              language,
              '群状态正在同步，请刷新。',
              'Group state is syncing. Refresh to continue.',
            ),
          );
      } catch (issue) {
        if (!active()) return;
        if (issue instanceof MiaoxunApiError && issue.status === 404) {
          setDetails(undefined);
          latest.current = undefined;
          Promise.resolve(groupChanged.current?.()).catch(() => undefined);
        }
        if (showError) setError(groupError(language, issue, true));
      } finally {
        if (active()) setLoading(false);
      }
    },
    [groupId, isCurrent, language, project, token],
  );

  useEffect(() => {
    if (!latest.current || (groupRevision ?? 0) > latest.current.revision)
      load();
  }, [groupRevision, load]);

  const navigate = (next?: Page) => {
    if (write.current) return;
    Keyboard.dismiss();
    setPage(next);
    setError('');
    setFeedback('');
  };
  const closeNested = () => {
    if (page?.kind === 'confirm' && page.member) {
      navigate({
        kind: 'member',
        id: page.member.id,
        fromMemberList: page.fromMemberList,
      });
    } else if (page?.kind === 'mute') {
      navigate({
        kind: 'member',
        id: page.id,
        fromMemberList: page.fromMemberList,
      });
    } else if (page?.kind === 'member' && page.fromMemberList)
      navigate({ kind: 'members' });
    else if (page?.kind === 'publish-announcement' && !write.current)
      setPage(page.draft);
    else navigate();
  };
  const confirmationBack = useRef<(() => void) | undefined>(undefined);
  const rememberConfirmationBack = useCallback((close?: () => void) => {
    confirmationBack.current = close;
  }, []);
  const nestedCloseRef = useRef(closeNested);
  nestedCloseRef.current = () => (confirmationBack.current ?? closeNested)();
  const nestedBack = Boolean(page);
  useEffect(() => {
    onNestedBackChange(nestedBack ? () => nestedCloseRef.current() : undefined);
    return () => onNestedBackChange();
  }, [nestedBack, onNestedBackChange]);

  const update = async (
    revision: number,
    run: () => Promise<GroupChatDetailsDTO>,
    result?: { page: Page; muteFeedback?: string },
  ) => {
    if (write.current || !isCurrent()) return;
    if (
      revision !== latest.current?.revision ||
      (expectedRevision.current ?? 0) > revision
    ) {
      setError(
        groupError(
          language,
          new MiaoxunApiError('', { code: 'GROUP_STATE_CHANGED' }),
        ),
      );
      return;
    }
    const request = {};
    write.current = request;
    const active = () => isCurrent() && write.current === request;
    setWriting(true);
    setError('');
    setFeedback('');
    try {
      const value = await run();
      if (!active()) return;
      project(value);
      setPage(result?.page);
      setFeedback(result?.muteFeedback ?? t('已保存', 'Saved'));
      try {
        await groupChanged.current?.(value);
      } catch {
        if (active())
          setFeedback(
            t(
              '已保存，会话列表同步失败。',
              'Saved. Could not refresh the conversation list.',
            ),
          );
      }
    } catch (issue) {
      if (!active()) return;
      setError(groupError(language, issue));
      if (
        issue instanceof MiaoxunApiError &&
        (issue.status === 403 ||
          issue.status === 404 ||
          issue.status === 409 ||
          (Boolean(result?.muteFeedback) && issue.isNetworkError))
      )
        await load(false);
    } finally {
      if (active()) setWriting(false);
      if (write.current === request) write.current = null;
    }
  };
  const endMembership = async (disbandRevision?: number) => {
    if (write.current || !isCurrent()) return;
    const request = {};
    write.current = request;
    setWriting(true);
    setError('');
    try {
      const result =
        disbandRevision === undefined
          ? await groupChatApi.leave(groupId, token)
          : await groupChatApi.disband(
              groupId,
              { baseRevision: disbandRevision },
              token,
            );
      if (isCurrent()) await onGroupLeft(result.groupManagementRevision);
    } catch (issue) {
      if (isCurrent()) {
        setError(groupError(language, issue));
        if (
          issue instanceof MiaoxunApiError &&
          (issue.status === 404 || issue.status === 409)
        )
          await load(false);
      }
    } finally {
      if (isCurrent()) setWriting(false);
      if (write.current === request) write.current = null;
    }
  };
  const goBack = () => {
    if (!write.current) onBack();
  };

  return {
    t,
    common,
    details,
    page,
    setPage,
    loading,
    writing,
    error,
    feedback,
    load,
    navigate,
    closeNested,
    rememberConfirmationBack,
    update,
    endMembership,
    goBack,
  };
}
