import React, { useEffect, useState } from 'react';
import {
  AppState,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AgentReadinessDTO,
  ProfileDTO,
  StationSiteDraftDTO,
} from '../../models/api';
import { AITaskDTO } from '../../models/aiTask';
import { supportsSiteDocuments } from '../../services/aiContract';
import { WorkspaceButton } from '../../shared/workspaceUi';
import { SiteDocumentPreview } from '../site-document';
import { useCurrentScope } from '../../shared/useCurrentScope';
import { useSiteSubmission } from './useSiteSubmission';
import {
  fontSizes,
  lineHeights,
  radii,
  spaces,
  workspaceTokens,
} from '../../shared/theme/tokens';
import { textFor } from '../../shared/i18n';
import { ThemeColors } from '../../shared/theme';
import { AITaskCard, Artifact, useAITasks } from '../ai';
import type { Language } from '../../models/language';
import { StationModule } from './StationPanelFrame';

type SiteBuilderProps = {
  token: string;
  active: boolean;
  palette: ThemeColors;
  language: Language;
  profile: ProfileDTO;
  readiness?: AgentReadinessDTO;
  siteDrafts: StationSiteDraftDTO[];
  onCreateDraft: (payload: {
    prompt: string;
    idempotencyKey: string;
  }) => Promise<{ task: AITaskDTO }>;
  onRefreshTaskArtifacts: () => Promise<unknown>;
  onActionMessage: (message: string) => void;
  onOpenTask: (task: AITaskDTO) => void;
};

export function SiteBuilder(props: SiteBuilderProps) {
  if (!props.token || !props.profile.userId) return null;
  return (
    <SiteForm
      key={JSON.stringify([props.token, props.profile.userId])}
      {...props}
    />
  );
}

function SiteForm({
  token,
  active,
  palette,
  language,
  profile,
  readiness,
  siteDrafts,
  onCreateDraft,
  onRefreshTaskArtifacts,
  onActionMessage,
  onOpenTask,
}: SiteBuilderProps) {
  const [reviewed, setReviewed] = useState<Record<string, string>>({});
  const [historyPreview, setHistoryPreview] = useState<string | null>(null);
  const [taskPreview, setTaskPreview] = useState<string | null>(null);
  const [currentPreview, setCurrentPreview] = useState(false);
  const [foreground, setForeground] = useState(
    AppState.currentState !== 'background' &&
      AppState.currentState !== 'inactive',
  );
  const visible = active && foreground;
  const isCurrent = useCurrentScope(visible);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state =>
      setForeground(state === 'active'),
    );
    return () => subscription.remove();
  }, []);
  const tasks = useAITasks({
    token,
    active: visible,
    kind: 'site_draft',
    onTaskReady: () => onRefreshTaskArtifacts(),
  });
  const supported = supportsSiteDocuments(token);
  useEffect(() => {
    if (!visible || !supported || tasks.error) {
      setReviewed({});
      setTaskPreview(null);
      setHistoryPreview(null);
      setCurrentPreview(false);
    }
  }, [visible, supported, tasks.error]);
  const {
    prompt,
    editPrompt,
    submitting,
    recoveryNotice,
    error,
    canCreate,
    createDraft,
  } = useSiteSubmission({
    owner: profile.userId,
    enabled: Boolean(
      visible && token && profile.userId && supported && readiness?.configured,
    ),
    onCreateDraft,
    onAccepted: task => {
      tasks.track(task);
      if (!isCurrent()) return;
      onActionMessage(
        textFor(language, '建站任务已接收', 'Site task accepted'),
      );
    },
  });
  if (!visible) return null;
  return (
    <StationModule
      palette={palette}
      title={textFor(language, '建站 Agent', 'Station Builder')}
      action={textFor(
        language,
        submitting ? '提交中' : '生成',
        submitting ? 'Submitting' : 'Create',
      )}
      actionDisabled={!canCreate}
      onAction={createDraft}
    >
      <View style={s.stack}>
        <Text style={[s.body, { color: palette.secondaryText }]}>
          {textFor(
            language,
            !supported
              ? '结构化页面服务尚未就绪，暂时无法生成或预览。'
              : readiness?.configured
              ? '描述你想要的页面。查看完整草稿并确认后保存，仅自己可见。'
              : '生成服务尚未就绪。已有草稿仍可查看。',
            !supported
              ? 'Structured pages are not ready on this server. Generation and preview are unavailable.'
              : readiness?.configured
              ? 'Describe your page. Review the full draft and confirm to save it privately.'
              : 'Generation is not ready. Existing drafts remain available to view.',
          )}
        </Text>
        {profile.stationConfig.siteDraftId ? (
          <View style={s.stack}>
            <WorkspaceButton
              palette={palette}
              variant="secondary"
              label={textFor(language, '查看当前页面', 'View current page')}
              onPress={() => setCurrentPreview(value => !value)}
            />
            <Text style={[s.body, { color: palette.secondaryText }]}>
              {textFor(
                language,
                '当前保存的生成页面，仅自己可见。',
                'Your saved generated page is private.',
              )}
            </Text>
            {currentPreview ? (
              <SiteDocumentPreview
                key={`current:${profile.stationConfig.siteDraftId}`}
                draftId={profile.stationConfig.siteDraftId}
                token={token}
                active={active}
                palette={palette}
                language={language}
                onClose={() => setCurrentPreview(false)}
              />
            ) : null}
          </View>
        ) : null}
        <TextInput
          accessibilityLabel={textFor(
            language,
            '小站主页需求',
            'Station page request',
          )}
          value={prompt}
          onChangeText={editPrompt}
          editable={!submitting}
          multiline
          maxLength={600}
          placeholder={textFor(
            language,
            '描述你想要的小站主页',
            'Describe the station page you want',
          )}
          placeholderTextColor={palette.secondaryText}
          style={[
            s.input,
            {
              backgroundColor: palette.input,
              borderColor: palette.border,
              color: palette.text,
            },
          ]}
        />
        {recoveryNotice ? (
          <Text style={[s.body, { color: palette.secondaryText }]}>
            {textFor(
              language,
              '上次提交尚未确认。可先查看任务列表，或继续提交原请求以确认是否已接收。',
              'The last submission is unconfirmed. Check the task list, or resubmit the same request to recover its result.',
            )}
          </Text>
        ) : null}
        {error || tasks.error || tasks.decisionError ? (
          <View style={s.stack}>
            <Text
              accessibilityRole="alert"
              style={[s.body, { color: palette.rose }]}
            >
              {error || tasks.decisionError || tasks.error}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                tasks.refresh();
              }}
              style={[s.button, { backgroundColor: palette.soft }]}
            >
              <Text style={{ color: palette.text }}>
                {textFor(language, '刷新任务', 'Refresh tasks')}
              </Text>
            </Pressable>
          </View>
        ) : null}
        {tasks.tasks.map(task => {
          const reviewKey = JSON.stringify([task.revision, task.approval]);
          const canConfirm = Boolean(
            supported &&
              !tasks.error &&
              task.approval &&
              task.status === 'awaiting_confirmation' &&
              reviewed[task.id] === reviewKey,
          );
          return (
            <View key={task.id} style={s.stack}>
              <AITaskCard
                task={task}
                token={token}
                palette={palette}
                language={language}
                busy={tasks.pendingTaskId !== null}
                canConfirm={canConfirm}
                onDecision={operation => {
                  if (!isCurrent() || (operation === 'confirm' && !canConfirm))
                    return;
                  tasks.decide(task, operation);
                }}
                renderArtifact={artifact => {
                  const previewKey = JSON.stringify([
                    task.id,
                    reviewKey,
                    artifact.id,
                  ]);
                  return (
                    <Artifact
                      artifact={artifact}
                      palette={palette}
                      language={language}
                      onPreview={
                        artifact.kind === 'site_draft'
                          ? () => {
                              setReviewed(current => ({
                                ...current,
                                [task.id]: '',
                              }));
                              setTaskPreview(current =>
                                current === previewKey ? null : previewKey,
                              );
                            }
                          : undefined
                      }
                    >
                      {taskPreview === previewKey ? (
                        <SiteDocumentPreview
                          key={previewKey}
                          draftId={artifact.id}
                          token={token}
                          active={active}
                          palette={palette}
                          language={language}
                          expected={
                            task.approval?.draftId === artifact.id
                              ? {
                                  documentHash: task.approval.draftHash,
                                  resourcesHash:
                                    task.approval.resourcesHash || '',
                                }
                              : undefined
                          }
                          onClose={() => setTaskPreview(null)}
                          onInvalidated={() => {
                            if (isCurrent())
                              setReviewed(current => ({
                                ...current,
                                [task.id]: '',
                              }));
                          }}
                          onReviewed={() => {
                            if (
                              isCurrent() &&
                              task.approval?.draftId === artifact.id
                            )
                              setReviewed(current => ({
                                ...current,
                                [task.id]: reviewKey,
                              }));
                          }}
                        />
                      ) : null}
                    </Artifact>
                  );
                }}
              />
              <WorkspaceButton
                label={textFor(language, '查看原任务', 'View original task')}
                palette={palette}
                variant="secondary"
                onPress={() => {
                  if (isCurrent()) onOpenTask(task);
                }}
              />
            </View>
          );
        })}
        <Text
          accessibilityRole="header"
          style={[s.title, { color: palette.text }]}
        >
          {textFor(language, '已保存的草稿', 'Saved drafts')}
        </Text>
        {!siteDrafts.length ? (
          <Text style={[s.body, { color: palette.secondaryText }]}>
            {textFor(language, '暂无草稿', 'No drafts yet')}
          </Text>
        ) : null}
        {[...siteDrafts]
          .sort((a, b) =>
            String(b.createdAt).localeCompare(String(a.createdAt)),
          )
          .map(draft => (
            <Artifact
              key={draft.id}
              artifact={{
                kind: 'site_draft',
                id: draft.id,
                title: draft.title,
              }}
              palette={palette}
              language={language}
              onPreview={() =>
                setHistoryPreview(current =>
                  current === draft.id ? null : draft.id,
                )
              }
            >
              <Text style={[s.body, { color: palette.secondaryText }]}>
                {draft.id === profile.stationConfig.siteDraftId
                  ? textFor(
                      language,
                      '当前保存的页面 · 仅自己可见',
                      'Current saved page · Private',
                    )
                  : textFor(
                      language,
                      '只供查看；保存为当前页面需要任务的有效确认。',
                      'View only. Saving as the current page requires a valid task confirmation.',
                    )}
              </Text>
              {historyPreview === draft.id ? (
                <SiteDocumentPreview
                  key={`history:${draft.id}`}
                  draftId={draft.id}
                  token={token}
                  active={active}
                  onClose={() => setHistoryPreview(null)}
                  palette={palette}
                  language={language}
                />
              ) : null}
            </Artifact>
          ))}
      </View>
    </StationModule>
  );
}

const s = StyleSheet.create({
  stack: { gap: spaces.space12 },
  body: { fontSize: fontSizes.size14, lineHeight: lineHeights.size14 },
  title: { fontSize: fontSizes.size16, fontWeight: '600' },
  input: {
    minHeight: 100,
    borderWidth: 1,
    borderRadius: radii.radius12,
    padding: spaces.space12,
    textAlignVertical: 'top',
  },
  button: {
    minHeight: workspaceTokens.minTouch,
    padding: spaces.space12,
    borderRadius: radii.radius12,
  },
});
