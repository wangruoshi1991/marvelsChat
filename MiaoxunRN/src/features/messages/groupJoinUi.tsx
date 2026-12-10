import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { MiaoxunApiError } from '../../services/api/http';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import { WorkspaceButton } from '../../shared/workspaceUi';
import { ChatHeader } from '../../shared/ui';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { Language } from '../session/sessionTypes';
import { messageTimeText } from './messageUtils';

export function useGroupJoinAction(scope: unknown, language: Language) {
  const isCurrent = useCurrentScope(scope);
  const task = useRef<{ scope: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useCallback(
    async (
      action: (current: () => boolean) => Promise<void>,
      failure: readonly [string, string],
    ) => {
      if (task.current?.scope === scope || !isCurrent()) return;
      const request = { scope };
      task.current = request;
      const current = () => isCurrent() && task.current === request;
      setBusy(true);
      setError('');
      try {
        await action(current);
      } catch (issue) {
        if (current()) setError(groupJoinError(language, issue, failure));
      } finally {
        if (current()) setBusy(false);
        if (task.current === request) task.current = null;
      }
    },
    [isCurrent, language, scope],
  );
  return { busy, error, run };
}

export function groupJoinError(
  language: Language,
  issue: unknown,
  failure: readonly [string, string],
) {
  const apiError = issue instanceof MiaoxunApiError ? issue : undefined;
  if (apiError?.status === 429)
    return textFor(
      language,
      '操作过于频繁，请稍后再试。',
      'Too many attempts. Try again later.',
    );
  const code = apiError?.code;
  let message = failure;
  switch (code) {
    case 'GROUP_JOIN_CODE_INVALID':
      message = [
        '二维码已过期或失效，请索取新码。',
        'This code expired or was revoked. Ask for a new code.',
      ];
      break;
    case 'GROUP_MEMBER_ALREADY_ACTIVE':
      message = ['你已在这个群聊中。', 'You are already in this group.'];
      break;
    case 'GROUP_JOIN_REQUEST_NOT_FOUND':
    case 'GROUP_JOIN_REQUEST_RESOLVED':
      message = [
        '申请已变化，请刷新查看当前状态。',
        'The request has changed. Refresh to see its current status.',
      ];
      break;
    case 'GROUP_JOIN_PENDING_LIMIT':
      message = [
        '待处理申请已达上限，请稍后再试。',
        'The pending request limit was reached. Try again later.',
      ];
      break;
    case 'GROUP_MEMBER_LIMIT':
      message = [
        '群人数已满，申请仍待审批。',
        'The group is full. The request is still pending.',
      ];
      break;
    case 'GROUP_JOIN_APPLICANT_UNAVAILABLE':
      message = [
        '申请人的账号当前不可用。',
        'The applicant’s account is unavailable.',
      ];
      break;
    case 'GROUP_PERMISSION_REQUIRED':
    case 'GROUP_NOT_FOUND':
      message = [
        '当前群权限已变化，请刷新。',
        'Group access has changed. Refresh and try again.',
      ];
      break;
  }
  return textFor(language, ...message);
}

export function GroupJoinPage({
  palette,
  language,
  title,
  label,
  busy,
  error,
  notice,
  onBack,
  children,
}: {
  palette: ThemeColors;
  language: Language;
  title: string;
  label: string;
  busy: boolean;
  error: string;
  notice?: string;
  onBack: () => void;
  children?: React.ReactNode;
}) {
  return (
    <View style={s.page}>
      <ChatHeader
        palette={palette}
        language={language}
        title={title}
        onBack={onBack}
      />
      <ScrollView contentContainerStyle={s.content}>
        {busy ? (
          <ActivityIndicator accessibilityLabel={label} color={palette.text} />
        ) : null}
        {error ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[
              s.note,
              s.error,
              { color: palette.text, borderColor: palette.rose },
            ]}
          >
            {error}
          </Text>
        ) : null}
        {notice ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[s.note, { color: palette.text }]}
          >
            {notice}
          </Text>
        ) : null}
        {children}
      </ScrollView>
    </View>
  );
}

export function GroupJoinCard({
  palette,
  title,
  detail,
  children,
}: {
  palette: ThemeColors;
  title: string;
  detail?: string;
  children?: React.ReactNode;
}) {
  return (
    <View
      style={[
        s.card,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <Text
        accessibilityRole="header"
        style={[s.title, { color: palette.text }]}
      >
        {title}
      </Text>
      {detail ? (
        <Text style={[s.note, { color: palette.secondaryText }]}>{detail}</Text>
      ) : null}
      {children}
    </View>
  );
}

export function GroupJoinConfirmation({
  palette,
  language,
  question,
  confirm,
  onConfirm,
  onCancel,
}: {
  palette: ThemeColors;
  language: Language;
  question: string;
  confirm: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <>
      <Text
        accessibilityLiveRegion="polite"
        style={[s.note, { color: palette.text }]}
      >
        {question}
      </Text>
      <WorkspaceButton
        palette={palette}
        variant="secondary"
        label={confirm}
        onPress={onConfirm}
      />
      <WorkspaceButton
        palette={palette}
        variant="secondary"
        label={textFor(language, '取消', 'Cancel')}
        onPress={onCancel}
      />
    </>
  );
}

export function groupJoinDate(language: Language, value: string) {
  const date = new Date(value);
  if (!Number.isFinite(+date)) return '';
  if (language === 'zh') {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${messageTimeText(
      value,
    )}`;
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

const s = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 16 },
  content: { paddingTop: 12, paddingBottom: 24, gap: 12 },
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 10,
  },
  title: { fontSize: 17, fontWeight: '700' },
  note: { fontSize: 14, lineHeight: 21 },
  error: { borderLeftWidth: 3, paddingLeft: 10 },
});
