import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type {
  AlbumChangeDecision,
  AlbumChangePreview,
  PendingAlbumChange,
} from '../../models/albumChangePreview';
import { albumChangeReceiptMatches } from '../../models/albumChangePreview';
import { albumChangeApi } from '../../services/api/albumChangeApi';
import { MiaoxunApiError } from '../../services/api/http';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import type { Language } from '../session/sessionTypes';
import { Action } from './ContentPreviewMessageCard';
import { PrivateReferenceImage } from './PrivateReferenceImage';

type State = {
  preview?: AlbumChangePreview;
  loading?: boolean;
  busy?: boolean;
  error?: 'read' | 'decision';
  retry?: AlbumChangeDecision;
};

export function AlbumChangeMessageCard({
  token,
  threadId,
  messageId,
  previewId,
  active,
  blocked,
  palette,
  language,
  onApplied,
}: {
  token: string;
  threadId: string;
  messageId: string;
  previewId: string;
  active: boolean;
  blocked: boolean;
  palette: ThemeColors;
  language: Language;
  onApplied?: () => void;
}) {
  const [state, setState] = useState<State>({ loading: true });
  const requestEpoch = useRef(0);
  const mounted = useRef(false);
  const current = useRef({ active, blocked });
  current.current = { active, blocked };
  const mutating = useRef(false);
  const confirmedReceipt = useRef(false);
  const reportApplied = useRef(onApplied);
  reportApplied.current = onApplied;
  const shown = useRef<AlbumChangePreview | undefined>(undefined);
  const uncertain = useRef<
    { operation: AlbumChangeDecision; preview: PendingAlbumChange } | undefined
  >(undefined);
  const t = (zh: string, en: string) => textFor(language, zh, en);

  const read = useCallback(
    async (afterFailure = false) => {
      if (!mounted.current || !current.current.active) return;
      const request = ++requestEpoch.current;
      const isCurrent = () =>
        mounted.current &&
        current.current.active &&
        requestEpoch.current === request;
      setState({ loading: true });
      try {
        const preview = await albumChangeApi.get(token, previewId);
        if (!isCurrent()) return;
        const previous = shown.current;
        if (
          preview.id !== previewId ||
          preview.threadId !== threadId ||
          preview.outputMessageId !== messageId ||
          (previous &&
            (preview.snapshotHash !== previous.snapshotHash ||
              preview.revision !==
                previous.revision +
                  (preview.status === previous.status ? 0 : 1) ||
              preview.kind !== previous.kind ||
              (previous.status !== 'pending' &&
                preview.status !== previous.status) ||
              (previous.status === 'pending' &&
                preview.status === 'confirmed' &&
                !albumChangeReceiptMatches(previous, preview))))
        )
          throw new Error('Mismatched album change preview');
        shown.current = preview;
        if (
          preview.status === 'confirmed' &&
          previous?.status === 'pending' &&
          !confirmedReceipt.current
        ) {
          confirmedReceipt.current = true;
          reportApplied.current?.();
        }
        const intent = uncertain.current;
        if (
          preview.status !== 'pending' ||
          !intent ||
          !preview.allowedActions.includes(intent.operation) ||
          preview.revision !== intent.preview.revision ||
          preview.snapshotHash !== intent.preview.snapshotHash
        )
          uncertain.current = undefined;
        setState({
          preview,
          retry: uncertain.current?.operation,
          error:
            afterFailure && preview.status === 'pending' && !uncertain.current
              ? 'decision'
              : undefined,
        });
      } catch {
        if (isCurrent()) setState({ error: 'read' });
      }
    },
    [token, previewId, threadId, messageId],
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (active && !mutating.current) read();
    return () => {
      requestEpoch.current += 1;
    };
  }, [active, read]);

  const decide = async (operation: AlbumChangeDecision) => {
    const preview = shown.current;
    if (
      !current.current.active ||
      !mounted.current ||
      current.current.blocked ||
      mutating.current ||
      state.loading ||
      state.preview !== preview ||
      preview?.status !== 'pending' ||
      !preview.allowedActions.includes(operation) ||
      (uncertain.current && uncertain.current.operation !== operation)
    )
      return;
    mutating.current = true;
    uncertain.current = { operation, preview };
    setState({ preview, busy: true });
    try {
      const next = await albumChangeApi.decide(token, preview, operation);
      shown.current = next;
      uncertain.current = undefined;
      if (next.status === 'confirmed' && !confirmedReceipt.current) {
        confirmedReceipt.current = true;
        reportApplied.current?.();
      }
      if (mounted.current && current.current.active)
        setState({ preview: next });
    } catch (error) {
      if (
        error instanceof MiaoxunApiError &&
        error.status &&
        error.status >= 400 &&
        error.status < 500
      )
        uncertain.current = undefined;
      read(true);
    } finally {
      mutating.current = false;
    }
  };

  const preview = active ? state.preview : undefined;
  const busy = Boolean(state.busy || state.loading || blocked || !active);
  const kind = preview?.kind || shown.current?.kind || 'rename';
  const copy = {
    rename: {
      pending: t('待确认改名', 'Rename awaiting confirmation'),
      confirmed: t('相册已改名', 'Album renamed'),
      rejected: t('已取消改名', 'Rename cancelled'),
      confirm: t('确认改名', 'Confirm rename'),
      retry: t('重试确认改名', 'Retry rename'),
      paused: t(
        '相册改名暂时停用，可刷新查看或取消本提案。',
        'Album renaming is paused. Refresh or cancel this proposal.',
      ),
    },
    move_photo: {
      pending: t('待确认移动照片', 'Photo move awaiting confirmation'),
      confirmed: t('照片已移动', 'Photo moved'),
      rejected: t('已取消移动照片', 'Photo move cancelled'),
      confirm: t('确认移动照片', 'Confirm photo move'),
      retry: t('重试移动照片', 'Retry photo move'),
      paused: t(
        '移动照片暂时停用，可刷新查看或取消本提案。',
        'Photo moves are paused. Refresh or cancel this proposal.',
      ),
    },
    append_tags: {
      pending: t('待确认追加标签', 'New tags awaiting confirmation'),
      confirmed: t('已追加标签', 'Tags added'),
      rejected: t('已取消追加标签', 'Tag addition cancelled'),
      confirm: t('确认追加标签', 'Confirm new tags'),
      retry: t('重试追加标签', 'Retry adding tags'),
      paused: t(
        '追加标签暂时停用，可刷新查看或取消本提案。',
        'Adding tags is paused. Refresh or cancel this proposal.',
      ),
    },
  }[kind];
  const testId = `album-${kind.replaceAll('_', '-')}`;
  const statuses = {
    ...copy,
    expired: t(
      '提案已过期，请在聊天中重新提出。',
      'Proposal expired. Ask again in chat.',
    ),
    superseded: t(
      '已有新提案，本提案已失效。',
      'Replaced by a newer proposal.',
    ),
    changed: t(
      preview?.kind === 'rename'
        ? '相册已有变化，请在聊天中重新提出。'
        : '照片或相册已有变化，请在聊天中重新提出。',
      'The original photo or album has changed. Ask again in chat.',
    ),
    revoked: t('相册 Agent 授权已变化。', 'Album Agent access has changed.'),
  };
  const visibility = {
    private: t('私密', 'Private'),
    friends: t('好友可见', 'Friends'),
    public: t('公开', 'Public'),
  };

  return (
    <View
      style={s.offset}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
    >
      <View
        testID={`${testId}-card`}
        style={[
          s.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <Text
          accessibilityLiveRegion="polite"
          style={[s.title, { color: palette.text }]}
        >
          {state.busy && active
            ? t('正在提交相册操作', 'Saving album change')
            : preview
            ? statuses[preview.status]
            : active && state.error
            ? t('无法读取相册提案', 'Could not load the album proposal')
            : t('正在读取相册提案', 'Loading album proposal')}
        </Text>
        {preview?.status === 'pending' ? (
          <>
            {preview.kind === 'rename' ? (
              <>
                <Text style={{ color: palette.text }}>
                  {t('原名称', 'Current name')}
                  {'：'}
                  {preview.snapshot.oldTitle}
                </Text>
                <Text style={{ color: palette.text }}>
                  {t('新名称', 'New name')}
                  {'：'}
                  {preview.snapshot.newTitle}
                </Text>
                <Text style={{ color: palette.secondaryText }}>
                  {t('可见性', 'Visibility')}
                  {'：'}
                  {visibility[preview.snapshot.visibility]}
                </Text>
              </>
            ) : (
              <>
                <View style={s.photo}>
                  <PrivateReferenceImage
                    key={preview.snapshot.mediaId}
                    token={token}
                    mediaAssetId={preview.snapshot.mediaId}
                    label={
                      preview.snapshot.filename ||
                      t('所选照片', 'Selected photo')
                    }
                    palette={palette}
                    language={language}
                    style={s.thumbnail}
                  />
                  <Text style={[s.filename, { color: palette.text }]}>
                    {preview.snapshot.filename ||
                      t('未命名照片', 'Unnamed photo')}
                  </Text>
                </View>
                {preview.kind === 'move_photo' ? (
                  <>
                    <Text style={{ color: palette.text }}>
                      {t('原相册', 'From')}
                      {'：'}
                      {preview.snapshot.sourceAlbum?.title ||
                        t('未归入相册', 'No album')}
                    </Text>
                    <Text style={{ color: palette.text }}>
                      {t('目标相册', 'To')}
                      {'：'}
                      {preview.snapshot.targetAlbum.title}
                    </Text>
                    <Text style={{ color: palette.secondaryText }}>
                      {t(
                        '目标相册可见性：私密',
                        'Destination visibility: Private',
                      )}
                    </Text>
                  </>
                ) : (
                  [
                    {
                      label: t('原有标签', 'Existing tags'),
                      tags: preview.snapshot.existingTags,
                    },
                    {
                      label: t('将追加', 'Tags to add'),
                      tags: preview.snapshot.addedTags,
                    },
                    {
                      label: t('保存后标签', 'Final tags'),
                      tags: preview.snapshot.finalTags,
                    },
                  ].map(({ label, tags }) => (
                    <View key={label} style={s.tagGroup}>
                      <Text style={{ color: palette.secondaryText }}>
                        {label}
                      </Text>
                      {tags.length ? (
                        <View style={s.tags}>
                          {tags.map((tag, index) => (
                            <Text
                              key={`${index}:${tag}`}
                              style={[
                                s.tag,
                                {
                                  color: palette.text,
                                  backgroundColor: palette.soft,
                                },
                              ]}
                            >
                              {tag}
                            </Text>
                          ))}
                        </View>
                      ) : (
                        <Text style={{ color: palette.text }}>
                          {t('无', 'None')}
                        </Text>
                      )}
                    </View>
                  ))
                )}
              </>
            )}
            {state.retry ? (
              <Text accessibilityRole="alert" style={{ color: palette.rose }}>
                {t(
                  '上次操作的回执尚未确认。可刷新查看，或重试原操作。',
                  'The last outcome is unconfirmed. Refresh or retry the original action.',
                )}
              </Text>
            ) : null}
            {state.error === 'decision' ? (
              <Text accessibilityRole="alert" style={{ color: palette.rose }}>
                {t(
                  '本次操作未获确认，已重新读取当前提案。',
                  'The operation was not confirmed. The proposal has been refreshed.',
                )}
              </Text>
            ) : null}
            {!preview.allowedActions.includes('confirm') ? (
              <Text style={{ color: palette.secondaryText }}>
                {copy.paused}
              </Text>
            ) : null}
            <View style={s.actions}>
              {preview.allowedActions.includes('confirm') ? (
                <Action
                  testID={`${testId}-confirm`}
                  label={state.retry === 'confirm' ? copy.retry : copy.confirm}
                  palette={palette}
                  primary
                  disabled={busy || state.retry === 'reject'}
                  onPress={() => {
                    decide('confirm');
                  }}
                />
              ) : null}
              <Action
                testID={`${testId}-reject`}
                label={
                  state.retry === 'reject'
                    ? t('重试取消', 'Retry cancellation')
                    : t('取消提案', 'Reject proposal')
                }
                palette={palette}
                disabled={busy || state.retry === 'confirm'}
                onPress={() => {
                  decide('reject');
                }}
              />
            </View>
          </>
        ) : null}
        {active &&
        (state.retry ||
          state.error === 'read' ||
          (preview?.status === 'pending' &&
            !preview.allowedActions.includes('confirm'))) ? (
          <Action
            testID={`${testId}-refresh`}
            label={t('刷新查看', 'Refresh')}
            palette={palette}
            disabled={busy}
            onPress={() => {
              read();
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  offset: { alignSelf: 'stretch', marginLeft: 42 },
  card: {
    width: '100%',
    maxWidth: 360,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 12,
    gap: 8,
    marginTop: 8,
  },
  title: { fontSize: 16, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  photo: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumbnail: { width: 82, height: 82, borderRadius: 8 },
  filename: { flex: 1, fontWeight: '600' },
  tagGroup: { gap: 4 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  tag: { paddingVertical: 4, paddingHorizontal: 7, borderRadius: 6 },
});
