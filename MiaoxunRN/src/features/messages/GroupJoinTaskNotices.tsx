import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Bell, ChevronRight, UserRoundPlus } from 'lucide-react-native';
import type { NoticeDTO } from '../../models/api';
import type {
  GroupJoinDecision,
  GroupJoinTaskApprovalDTO,
} from '../../services/api/groupChatJoinApi';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import { WorkspaceButton, workspaceTokens } from '../../shared/workspaceUi';
import type { Language } from '../session/sessionTypes';

type GroupJoinApprovals = {
  requests: GroupJoinTaskApprovalDTO[];
  busyIds: ReadonlySet<string>;
  listError: boolean;
  resultsUnavailable?: boolean;
  onRetry: () => void;
  actionError?: { id: string; message: string };
  onDecide: (
    request: GroupJoinTaskApprovalDTO,
    decision: GroupJoinDecision,
  ) => void;
};

export type GroupJoinTasks = {
  notices: NoticeDTO[];
  onOpen: (notice?: NoticeDTO) => void;
  onRefresh?: () => Promise<void>;
  approvals?: GroupJoinApprovals;
  hasMyPendingRequests?: boolean;
  myRequestsError?: boolean;
};

export function hasGroupJoinTaskNotices(tasks?: GroupJoinTasks) {
  return Boolean(
    tasks &&
      (tasks.notices.length ||
        tasks.hasMyPendingRequests ||
        tasks.myRequestsError ||
        tasks.approvals?.requests.length ||
        tasks.approvals?.listError ||
        tasks.approvals?.resultsUnavailable ||
        tasks.approvals?.actionError),
  );
}

export function GroupJoinTaskNotices({
  palette,
  language,
  fontSize,
  tasks,
}: {
  palette: ThemeColors;
  language: Language;
  fontSize: number;
  tasks?: GroupJoinTasks;
}) {
  if (!tasks || !hasGroupJoinTaskNotices(tasks)) return null;
  const resultsUnavailable = tasks.approvals?.resultsUnavailable;
  const approvals = resultsUnavailable ? undefined : tasks.approvals;
  const listError = approvals?.listError || tasks.myRequestsError;
  const retry = tasks.onRefresh ?? approvals?.onRetry;
  const orphanedError =
    approvals?.actionError &&
    !approvals.requests.some(
      request => request.id === approvals.actionError?.id,
    )
      ? approvals.actionError.message
      : undefined;

  return (
    <View style={s.section}>
      {resultsUnavailable ? (
        <View
          style={[
            s.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text
            accessibilityRole="alert"
            style={{ color: palette.text, fontSize }}
          >
            {textFor(
              language,
              '当前服务暂未支持审批结果记录，待服务更新后可处理申请。',
              'Approval results are unavailable. Requests can be handled after the service is updated.',
            )}
          </Text>
        </View>
      ) : null}
      {listError ? (
        <View
          style={[
            s.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text
            accessibilityRole="alert"
            style={{ color: palette.text, fontSize }}
          >
            {textFor(
              language,
              '暂时无法读取入群申请。',
              'Could not load group join requests.',
            )}
          </Text>
          {retry ? (
            <WorkspaceButton
              palette={palette}
              variant="secondary"
              label={textFor(language, '重试', 'Retry')}
              accessibilityLabel={textFor(
                language,
                '重试读取入群申请',
                'Retry loading group join requests',
              )}
              onPress={retry}
              style={s.retry}
            />
          ) : null}
        </View>
      ) : null}
      {orphanedError ? (
        <ApprovalError
          message={orphanedError}
          palette={palette}
          fontSize={fontSize}
        />
      ) : null}
      {approvals?.requests.map(request => (
        <GroupJoinApprovalCard
          key={request.id}
          request={request}
          busy={approvals.busyIds.has(request.id)}
          error={
            approvals.actionError?.id === request.id
              ? approvals.actionError.message
              : undefined
          }
          palette={palette}
          language={language}
          fontSize={fontSize}
          onDecide={approvals.onDecide}
        />
      ))}
      {tasks.notices.map(notice => (
        <JoinRequestRow
          key={notice.id}
          palette={palette}
          fontSize={fontSize}
          title={
            notice.kind === 'group.join.approved'
              ? textFor(
                  language,
                  '入群申请已通过',
                  'Group join request approved',
                )
              : notice.payload?.groupDisbanded === true
              ? textFor(
                  language,
                  '群聊已解散，入群申请未通过',
                  'Group disbanded, join request declined',
                )
              : textFor(
                  language,
                  '入群申请未通过',
                  'Group join request declined',
                )
          }
          detail={
            typeof notice.payload?.groupTitle === 'string'
              ? notice.payload.groupTitle.trim() || undefined
              : undefined
          }
          unread={!notice.readAt}
          onPress={() => tasks.onOpen(notice)}
        />
      ))}
      {tasks.hasMyPendingRequests ? (
        <JoinRequestRow
          palette={palette}
          fontSize={fontSize}
          title={textFor(
            language,
            '查看待审批申请',
            'View pending join requests',
          )}
          onPress={() => tasks.onOpen()}
        />
      ) : null}
    </View>
  );
}

function GroupJoinApprovalCard({
  request,
  busy,
  error,
  palette,
  language,
  fontSize,
  onDecide,
}: {
  request: GroupJoinTaskApprovalDTO;
  busy: boolean;
  error?: string;
  palette: ThemeColors;
  language: Language;
  fontSize: number;
  onDecide: GroupJoinApprovals['onDecide'];
}) {
  const applicant = request.applicant.displayName;
  const { groupTitle } = request;
  const pending = request.status === 'pending';
  return (
    <View
      testID={`group-join-task-approval-${request.id}`}
      style={[
        s.card,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <View style={s.cardHeading}>
        <UserRoundPlus
          accessible={false}
          color={palette.secondaryText}
          size={18}
        />
        <View style={s.details}>
          <Text
            accessibilityRole="header"
            style={[s.label, { color: palette.text, fontSize }]}
          >
            {applicant}
          </Text>
          <Text style={{ color: palette.secondaryText, fontSize }}>
            {textFor(
              language,
              `申请加入「${groupTitle}」`,
              `Requested to join ${groupTitle}`,
            )}
          </Text>
        </View>
        {pending && busy ? (
          <ActivityIndicator
            size="small"
            color={palette.secondaryText}
            accessibilityLabel={textFor(
              language,
              '正在处理申请',
              'Processing request',
            )}
          />
        ) : null}
      </View>
      {error ? (
        <ApprovalError message={error} palette={palette} fontSize={fontSize} />
      ) : null}
      {pending ? (
        <View style={s.actions}>
          <WorkspaceButton
            palette={palette}
            variant="secondary"
            label={textFor(language, '拒绝', 'Decline')}
            accessibilityLabel={textFor(
              language,
              `拒绝${applicant}加入${groupTitle}`,
              `Decline ${applicant}'s request to join ${groupTitle}`,
            )}
            testID={`group-join-task-reject-${request.id}`}
            disabled={busy}
            labelStyle={{ fontSize }}
            onPress={() => onDecide(request, 'reject')}
            style={s.action}
          />
          <WorkspaceButton
            palette={palette}
            label={textFor(language, '同意', 'Approve')}
            accessibilityLabel={textFor(
              language,
              `同意${applicant}加入${groupTitle}`,
              `Approve ${applicant}'s request to join ${groupTitle}`,
            )}
            testID={`group-join-task-approve-${request.id}`}
            disabled={busy}
            labelStyle={{ fontSize }}
            onPress={() => onDecide(request, 'approve')}
            style={s.action}
          />
        </View>
      ) : (
        <View style={[s.decision, { backgroundColor: palette.soft }]}>
          <Text
            testID={`group-join-task-status-${request.id}`}
            accessibilityLiveRegion="polite"
            style={[s.label, { color: palette.text, fontSize }]}
          >
            {request.status === 'approved'
              ? textFor(language, '已通过', 'Approved')
              : request.status === 'rejected'
              ? textFor(language, '已拒绝', 'Declined')
              : textFor(language, '已撤回', 'Withdrawn')}
          </Text>
        </View>
      )}
    </View>
  );
}

function ApprovalError({
  message,
  palette,
  fontSize,
}: {
  message: string;
  palette: ThemeColors;
  fontSize: number;
}) {
  return (
    <Text
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{ color: palette.text, fontSize }}
    >
      {message}
    </Text>
  );
}

function JoinRequestRow({
  palette,
  fontSize,
  title,
  detail,
  unread,
  onPress,
}: {
  palette: ThemeColors;
  fontSize: number;
  title: string;
  detail?: string;
  unread?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={detail}
      onPress={onPress}
      style={[
        s.row,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <Bell
        accessible={false}
        color={unread ? palette.text : palette.secondaryText}
        size={18}
      />
      <View style={s.details}>
        <Text style={[s.label, { color: palette.text, fontSize }]}>
          {title}
        </Text>
        {detail ? (
          <Text style={{ color: palette.secondaryText, fontSize }}>
            {detail}
          </Text>
        ) : null}
      </View>
      <ChevronRight
        accessible={false}
        color={palette.secondaryText}
        size={18}
      />
    </Pressable>
  );
}

const s = StyleSheet.create({
  section: { alignSelf: 'stretch', gap: 6 },
  card: { padding: 12, borderRadius: 12, borderWidth: 1, gap: 10 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  details: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
  decision: {
    minHeight: workspaceTokens.minTouch,
    paddingHorizontal: workspaceTokens.space.md,
    paddingVertical: workspaceTokens.space.sm,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retry: { alignSelf: 'flex-start' },
  row: {
    minHeight: 44,
    alignSelf: 'stretch',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  label: { fontWeight: '600' },
});
