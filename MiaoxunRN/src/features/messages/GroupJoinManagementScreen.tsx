import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import {
  groupChatJoinApi,
  groupJoinQRCodePayload,
  type GroupJoinCodeStatusDTO,
  type GroupJoinDecision,
  type GroupJoinIssuedCodeDTO,
  type GroupJoinManagerRequestDTO,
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
  groupId: string;
  groupTitle: string;
  token: string;
  palette: ThemeColors;
  language: Language;
  page: 'join-code' | 'join-requests';
  onBack: () => void;
  onConfirmationBackChange: (close?: () => void) => void;
};

type Confirmation =
  | 'rotate'
  | 'revoke'
  | {
      id: string;
      decision: GroupJoinDecision;
    };

const codeReadError = [
  '无法读取群二维码状态，请刷新。',
  'Could not load the group code. Refresh and try again.',
] as const;
const queueReadError = [
  '无法读取待审批申请，请刷新。',
  'Could not load pending requests. Refresh and try again.',
] as const;

export function GroupJoinManagementScreen({
  groupId,
  groupTitle,
  token,
  palette,
  language,
  page,
  onBack,
  onConfirmationBackChange,
}: Props) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const codePage = page === 'join-code';
  const { width } = useWindowDimensions();
  const scope = useMemo(
    () => ({ token, groupId, page }),
    [token, groupId, page],
  );
  const { busy, error, run } = useGroupJoinAction(scope, language);
  const [codeStatus, setCodeStatus] = useState<GroupJoinCodeStatusDTO>();
  const [issued, setIssued] = useState<GroupJoinIssuedCodeDTO>();
  const [queue, setQueue] = useState<GroupJoinManagerRequestDTO[]>();
  const [notice, setNotice] = useState('');
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [now, setNow] = useState(Date.now);
  const confirmOpen = confirmation !== undefined;
  useEffect(() => {
    if (!confirmOpen) return;
    onConfirmationBackChange(() => setConfirmation(undefined));
    return () => onConfirmationBackChange();
  }, [confirmOpen, onConfirmationBackChange]);
  const expiresAt = codeStatus?.expiresAt;
  const codeActive = Boolean(codeStatus?.active);
  const expiredLocally = Boolean(expiresAt && Date.parse(expiresAt) <= now);
  const displayedCode =
    codeActive && !expiredLocally && issued?.expiresAt === expiresAt
      ? issued?.code
      : undefined;

  useEffect(() => {
    if (!expiresAt) return;
    const remaining = Date.parse(expiresAt) - Date.now();
    if (remaining <= 0) return;
    const timer = setTimeout(() => {
      setNow(Date.now());
      setIssued(undefined);
    }, remaining + 10);
    return () => clearTimeout(timer);
  }, [expiresAt]);

  const refresh = useCallback(() => {
    setConfirmation(undefined);
    setNotice('');
    run(
      async current => {
        if (codePage) {
          const status = await groupChatJoinApi.readCode(groupId, token);
          if (!current()) return;
          setNow(Date.now());
          setCodeStatus(status);
          setIssued(currentCode =>
            status.active && status.expiresAt === currentCode?.expiresAt
              ? currentCode
              : undefined,
          );
        } else {
          const { requests } = await groupChatJoinApi.listPending(
            groupId,
            token,
          );
          if (current()) setQueue(requests);
        }
      },
      codePage ? codeReadError : queueReadError,
    );
  }, [codePage, groupId, run, token]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const changeCode = (revoke: boolean) => {
    setConfirmation(undefined);
    setNotice('');
    setIssued(undefined);
    setCodeStatus(undefined);
    run(
      async current => {
        if (revoke) {
          const status = await groupChatJoinApi.revokeCode(groupId, token);
          if (!current()) return;
          setCodeStatus(status);
          setNotice(t('二维码已停用。', 'Group code revoked.'));
        } else {
          const value = await groupChatJoinApi.issueCode(groupId, token);
          if (!current()) return;
          setNow(Date.now());
          setIssued(value);
          setCodeStatus({ active: true, expiresAt: value.expiresAt });
          setNotice(t('新二维码已生成。', 'New group code created.'));
        }
      },
      [
        '二维码操作未获确认，请刷新状态。',
        'The code change was not confirmed. Refresh its status.',
      ],
    );
  };

  const decide = (id: string, decision: GroupJoinDecision) => {
    setConfirmation(undefined);
    setNotice('');
    run(
      async current => {
        await groupChatJoinApi.decide(groupId, id, decision, token);
        if (!current()) return;
        setQueue(items => items?.filter(item => item.id !== id));
        setNotice(
          decision === 'approve'
            ? t('已同意入群。', 'Join request approved.')
            : t('已拒绝入群申请。', 'Join request declined.'),
        );
      },
      [
        '审批未获确认，请刷新申请。',
        'The decision was not confirmed. Refresh the requests.',
      ],
    );
  };

  const close = () => {
    if (confirmation) setConfirmation(undefined);
    else onBack();
  };
  const codeStatusText = displayedCode
    ? t(
        '用妙讯扫一扫，提交入群申请。',
        'Scan in Miaoxun to send a join request.',
      )
    : codeActive && expiredLocally
    ? t(
        '已到二维码显示的到期时间，请刷新状态。',
        'The displayed expiry time has passed. Refresh to check the code.',
      )
    : codeActive
    ? t(
        '已有有效二维码。要在此页显示新码，请重新生成。',
        'A code is active. Generate a new one to display it here.',
      )
    : t(
        '当前没有有效二维码。新码有效期为 24 小时。',
        'No code is active. New codes are valid for 24 hours.',
      );
  return (
    <GroupJoinPage
      palette={palette}
      language={language}
      title={
        codePage
          ? t('群二维码', 'Group QR code')
          : t('入群审批', 'Join requests')
      }
      label={t('正在读取群申请状态', 'Updating group join status')}
      busy={busy}
      error={error}
      notice={notice}
      onBack={close}
    >
      <WorkspaceButton
        palette={palette}
        variant="secondary"
        disabled={busy}
        label={t('刷新状态', 'Refresh status')}
        onPress={refresh}
      />
      {codePage && codeStatus ? (
        <GroupJoinCard
          palette={palette}
          title={groupTitle}
          detail={
            codeActive && expiresAt
              ? `${codeStatusText}\n${t(
                  '有效至',
                  'Valid until',
                )} ${groupJoinDate(language, expiresAt)}`
              : codeStatusText
          }
        >
          {displayedCode ? (
            <View
              accessible
              accessibilityLabel={t('入群二维码', 'Group join QR code')}
              style={s.code}
            >
              <QRCode
                value={groupJoinQRCodePayload(displayedCode)}
                size={Math.min(212, Math.max(100, width - 112))}
                quietZone={16}
              />
            </View>
          ) : null}
          {confirmation === 'rotate' || confirmation === 'revoke' ? (
            <GroupJoinConfirmation
              palette={palette}
              language={language}
              question={
                confirmation === 'rotate'
                  ? t(
                      '生成新码后，之前的二维码会立即失效，已提交的申请仍可审批。',
                      'Creating a new code immediately invalidates the previous one. Submitted requests stay pending.',
                    )
                  : t(
                      '停用此二维码？已提交的申请仍可审批。',
                      'Revoke this code? Submitted requests stay pending.',
                    )
              }
              confirm={
                confirmation === 'rotate'
                  ? t('确认重新生成', 'Replace code')
                  : t('确认停用', 'Revoke code')
              }
              onConfirm={() => changeCode(confirmation === 'revoke')}
              onCancel={() => setConfirmation(undefined)}
            />
          ) : (
            <>
              <WorkspaceButton
                palette={palette}
                label={
                  codeActive
                    ? t('重新生成二维码', 'Generate a new code')
                    : t('生成二维码', 'Generate QR code')
                }
                disabled={busy || Boolean(error)}
                onPress={() =>
                  codeActive ? setConfirmation('rotate') : changeCode(false)
                }
              />
              {codeActive ? (
                <WorkspaceButton
                  palette={palette}
                  variant="secondary"
                  disabled={busy || Boolean(error)}
                  label={t('停用二维码', 'Disable code')}
                  onPress={() => setConfirmation('revoke')}
                />
              ) : null}
            </>
          )}
        </GroupJoinCard>
      ) : null}
      {!codePage && queue?.length === 0 ? (
        <GroupJoinCard
          palette={palette}
          title={t('暂无待审批申请', 'No pending requests')}
        />
      ) : null}
      {!codePage &&
        queue?.map(request => {
          const selected =
            typeof confirmation === 'object' && confirmation.id === request.id
              ? confirmation.decision
              : undefined;
          return (
            <GroupJoinCard
              key={request.id}
              palette={palette}
              title={request.applicant.displayName}
              detail={`${t('申请时间', 'Requested')} ${groupJoinDate(
                language,
                request.createdAt,
              )}`}
            >
              {selected ? (
                <GroupJoinConfirmation
                  palette={palette}
                  language={language}
                  question={
                    selected === 'approve'
                      ? t(
                          '同意此人加入群聊？',
                          'Approve this person’s request to join?',
                        )
                      : t(
                          '拒绝此人的入群申请？',
                          'Decline this person’s request to join?',
                        )
                  }
                  confirm={
                    selected === 'approve'
                      ? t('确认同意', 'Confirm approval')
                      : t('确认拒绝', 'Confirm decline')
                  }
                  onConfirm={() => decide(request.id, selected)}
                  onCancel={() => setConfirmation(undefined)}
                />
              ) : (
                <>
                  <WorkspaceButton
                    palette={palette}
                    disabled={
                      busy || confirmation !== undefined || Boolean(error)
                    }
                    label={t('同意入群', 'Approve request')}
                    onPress={() =>
                      setConfirmation({ id: request.id, decision: 'approve' })
                    }
                  />
                  <WorkspaceButton
                    palette={palette}
                    variant="secondary"
                    disabled={
                      busy || confirmation !== undefined || Boolean(error)
                    }
                    label={t('拒绝申请', 'Decline request')}
                    onPress={() =>
                      setConfirmation({ id: request.id, decision: 'reject' })
                    }
                  />
                </>
              )}
            </GroupJoinCard>
          );
        })}
    </GroupJoinPage>
  );
}

const s = StyleSheet.create({
  code: { alignSelf: 'center', backgroundColor: '#fff', marginVertical: 4 },
});
