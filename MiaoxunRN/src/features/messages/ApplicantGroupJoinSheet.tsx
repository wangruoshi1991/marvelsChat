import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';

import {
  groupChatJoinApi,
  type GroupJoinRequestDTO,
} from '../../services/api/groupChatJoinApi';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import { WorkspaceButton } from '../../shared/workspaceUi';
import type { Language } from '../session/sessionTypes';
import {
  GroupJoinCard,
  GroupJoinConfirmation,
  GroupJoinPage,
  groupJoinDate,
  useGroupJoinAction,
} from './groupJoinUi';

type Props = {
  token: string;
  code?: string;
  targetRequestId?: string;
  palette: ThemeColors;
  language: Language;
  onClose: () => void;
  onOpenThread: (threadId: string) => Promise<void>;
  onConfirmationBackChange?: (cancel?: () => void) => void;
};

const readFailure = [
  '无法读取入群申请，请重试。',
  'Could not load join requests. Try again.',
] as const;
const previewFailure = [
  '无法读取二维码，请重试。',
  'Could not check the group code. Try again.',
] as const;

export function ApplicantGroupJoinSheet({
  token,
  code,
  targetRequestId,
  palette,
  language,
  onClose,
  onOpenThread,
  onConfirmationBackChange,
}: Props) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const scope = useMemo(() => ({ token, code }), [token, code]);
  const { busy, error, run } = useGroupJoinAction(scope, language);
  const [preview, setPreview] = useState<string>();
  const [showPreview, setShowPreview] = useState(Boolean(code));
  const [requests, setRequests] = useState<GroupJoinRequestDTO[]>();
  const [notice, setNotice] = useState('');
  const [confirmation, setConfirmation] = useState<string>();
  const confirmOpen = confirmation !== undefined;
  useLayoutEffect(() => {
    if (!confirmOpen || !onConfirmationBackChange) return;
    onConfirmationBackChange(() => setConfirmation(undefined));
    return () => onConfirmationBackChange();
  }, [confirmOpen, onConfirmationBackChange]);

  const loadPreview = useCallback(() => {
    if (!code) return;
    setPreview(undefined);
    run(async current => {
      const response = await groupChatJoinApi.preview(code, token);
      if (current()) setPreview(response.groupTitle);
    }, previewFailure);
  }, [code, run, token]);

  const loadRequests = useCallback(() => {
    run(async current => {
      const response = await groupChatJoinApi.listMyRequests(token);
      if (current()) setRequests(response.requests);
    }, readFailure);
  }, [run, token]);

  useEffect(() => {
    if (code) loadPreview();
    else loadRequests();
  }, [code, loadPreview, loadRequests]);

  const refresh = () => {
    setNotice('');
    setConfirmation(undefined);
    if (showPreview) loadPreview();
    else loadRequests();
  };

  const apply = () => {
    if (!code || !preview) return;
    run(
      async current => {
        const { request } = await groupChatJoinApi.submit(code, token);
        if (!current()) return;
        setRequests([request]);
        setShowPreview(false);
        setNotice(
          t(
            '申请已提交。群主或管理员会进行审批。',
            'Request sent. A group owner or admin will review it.',
          ),
        );
      },
      [
        '提交未获确认，请查看我的入群申请。',
        'Submission was not confirmed. Check My join requests.',
      ],
    );
  };

  const cancel = (id: string) => {
    setConfirmation(undefined);
    setNotice('');
    run(
      async current => {
        const { request } = await groupChatJoinApi.cancel(id, token);
        if (!current()) return;
        setRequests(items =>
          items?.map(item => (item.id === id ? request : item)),
        );
        setNotice(t('已撤回入群申请。', 'Join request withdrawn.'));
      },
      [
        '撤回未获确认，请刷新申请。',
        'Withdrawal was not confirmed. Refresh your requests.',
      ],
    );
  };

  const openGroup = (threadId: string) => {
    setNotice('');
    run(async () => {
      await onOpenThread(threadId);
    }, [
      '暂时无法打开群聊，请刷新申请后重试。',
      'Could not open the group. Refresh the request and try again.',
    ]);
  };

  const statusText: Record<GroupJoinRequestDTO['status'], string> = {
    pending: t('待审批', 'Pending'),
    approved: t('已通过', 'Approved'),
    rejected: t('未通过', 'Declined'),
    cancelled: t('已撤回', 'Withdrawn'),
  };
  const close = () => {
    if (confirmation) setConfirmation(undefined);
    else onClose();
  };
  const targetedRequest = requests?.find(
    request => request.id === targetRequestId,
  );
  const displayedRequests =
    targetedRequest && requests
      ? [
          targetedRequest,
          ...requests.filter(request => request !== targetedRequest),
        ]
      : requests;

  return (
    <GroupJoinPage
      palette={palette}
      language={language}
      title={
        showPreview
          ? t('申请入群', 'Join group')
          : t('我的入群申请', 'My join requests')
      }
      label={t('正在处理申请', 'Updating join requests')}
      busy={busy}
      error={error}
      notice={notice}
      onBack={close}
    >
      {showPreview ? (
        <GroupJoinCard
          palette={palette}
          title={preview ?? t('群二维码', 'Group QR code')}
          detail={
            preview
              ? t(
                  '提交后，群主或管理员审批通过即可入群。',
                  'A group owner or admin must approve your request before you can join.',
                )
              : undefined
          }
        >
          {preview ? (
            <WorkspaceButton
              palette={palette}
              disabled={busy || Boolean(error)}
              label={t('提交申请', 'Send request')}
              onPress={apply}
            />
          ) : null}
          {error ? (
            <WorkspaceButton
              palette={palette}
              variant="secondary"
              disabled={busy}
              label={t('重试读取二维码', 'Check code again')}
              onPress={refresh}
            />
          ) : null}
          <WorkspaceButton
            palette={palette}
            variant="secondary"
            disabled={busy}
            label={t('查看我的入群申请', 'View my join requests')}
            onPress={() => {
              setShowPreview(false);
              loadRequests();
            }}
          />
        </GroupJoinCard>
      ) : (
        <>
          <WorkspaceButton
            palette={palette}
            variant="secondary"
            disabled={busy}
            label={t('刷新申请', 'Refresh requests')}
            onPress={refresh}
          />
          {requests?.length === 0 ? (
            <GroupJoinCard
              palette={palette}
              title={t('暂无入群申请', 'No join requests')}
            />
          ) : null}
          {displayedRequests?.map(request => {
            const threadId = request.threadId;
            return (
              <GroupJoinCard
                key={request.id}
                palette={palette}
                title={request.groupTitle}
                detail={`${statusText[request.status]} · ${groupJoinDate(
                  language,
                  request.updatedAt,
                )}`}
              >
                {request.status === 'pending' ? (
                  confirmation === request.id ? (
                    <GroupJoinConfirmation
                      palette={palette}
                      language={language}
                      question={t(
                        '撤回这条入群申请？',
                        'Withdraw this join request?',
                      )}
                      confirm={t('确认撤回', 'Confirm withdrawal')}
                      onConfirm={() => cancel(request.id)}
                      onCancel={() => setConfirmation(undefined)}
                    />
                  ) : (
                    <WorkspaceButton
                      palette={palette}
                      variant="secondary"
                      disabled={busy}
                      label={t('撤回申请', 'Withdraw request')}
                      onPress={() => setConfirmation(request.id)}
                    />
                  )
                ) : null}
                {request.status === 'approved' && threadId ? (
                  <WorkspaceButton
                    palette={palette}
                    variant="secondary"
                    disabled={busy}
                    label={t('打开群聊', 'Open group')}
                    onPress={() => openGroup(threadId)}
                  />
                ) : null}
              </GroupJoinCard>
            );
          })}
        </>
      )}
    </GroupJoinPage>
  );
}
