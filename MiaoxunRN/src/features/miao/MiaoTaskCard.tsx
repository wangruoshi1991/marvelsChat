import React, { useCallback, useRef, useState } from 'react';
import {
  LayoutAnimation,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';
import {
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Layers,
  MoreHorizontal,
} from 'lucide-react-native';
import { AgentDTO } from '../../models/api';
import { ThemeColors } from '../../shared/theme';
import { useReduceMotion } from '../../shared/useReduceMotion';
import { textFor } from '../../shared/i18n';
import { Language } from '../session/sessionTypes';
import {
  AIContextActions,
  AIContextActionsHandle,
} from '../assist/AIContextActions';
import { MiaoTaskAgent } from './MiaoTaskAgent';
import type { MiaoCardViewState } from './miaoCardState';
import { useMiaoCardGesture } from './useMiaoCardGesture';
import type { UIPreferences } from '../../models/uiPreferences';
import {
  componentUIPreference,
  gestureUIPreference,
  orderedUIComponents,
  uiButtonSlot,
  uiFontSize,
  uiRowGap,
} from '../ui/uiPreferences';
import {
  fontSizes,
  lineHeights,
  radii,
  spaces,
  workspaceTokens,
} from '../../shared/theme/tokens';

/** Single tasks and collaborations share the same content and gesture surface. */
export function MiaoTaskCard({
  object,
  goal,
  status,
  detail,
  updatedLabel,
  participantIds,
  agents,
  palette,
  language,
  grid,
  failed,
  renderState,
  children,
  footerAction,
  uiPreferences,
  active = true,
  viewState: controlledViewState,
  onViewStateChange,
  ...actions
}: Omit<
  React.ComponentProps<typeof AIContextActions>,
  'children' | 'style' | 'ref'
> & {
  goal: string;
  status: string;
  detail?: string | null;
  updatedLabel?: string;
  participantIds: string[];
  agents: AgentDTO[];
  palette: ThemeColors;
  language: Language;
  grid: boolean;
  failed: boolean;
  /** Content for the PDF's S1/S2 states. Summary children stay in S0. */
  renderState?: (state: MiaoCardViewState) => React.ReactNode;
  children?: React.ReactNode;
  footerAction?: React.ReactNode;
  uiPreferences?: UIPreferences;
  active?: boolean;
  viewState?: MiaoCardViewState;
  onViewStateChange?: (state: MiaoCardViewState) => void;
}) {
  const { onOpen, openLabel, ...assistActions } = actions;
  const { width, fontScale } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const detailsPreference = componentUIPreference(
    uiPreferences,
    'miao',
    'miao.taskCard.details',
  );
  const participantsPreference = componentUIPreference(
    uiPreferences,
    'miao',
    'miao.taskCard.participants',
  );
  const miaoButtonScale = uiPreferences?.surfaces.miao.buttonScale ?? 1;
  const actionGap = Math.max(
    spaces.space4,
    uiRowGap(uiPreferences, 'miao') / 2,
  );
  const cardRadius = uiPreferences?.surfaces.miao.cardRadius;
  const resolvedCardRadius =
    cardRadius === undefined ||
    (uiPreferences?.revision === 0 && cardRadius === spaces.space16)
      ? radii.radius20
      : cardRadius;
  const actionOrder = orderedUIComponents(uiPreferences, 'miao', [
    'miao.taskCard.participants',
    'miao.taskCard.details',
  ]);
  const participantsSlot = uiButtonSlot(
    uiPreferences,
    'miao',
    'agentEntry',
    'miao.taskCard.participants',
  );
  const participantsGesture = gestureUIPreference(
    uiPreferences,
    'miao.taskCard.participantsSwipe',
  );
  const detailsGesture = gestureUIPreference(
    uiPreferences,
    'miao.taskCard.detailsSwipe',
  );
  const [localViewState, setLocalViewState] =
    useState<MiaoCardViewState>('summary');
  const viewState = controlledViewState ?? localViewState;
  const setViewState = useCallback(
    (next: MiaoCardViewState) => {
      if (controlledViewState === undefined) setLocalViewState(next);
      onViewStateChange?.(next);
    },
    [controlledViewState, onViewStateChange],
  );
  const assistSurface = useRef<AIContextActionsHandle>(null);
  const detailText = detail?.trim();
  const showDetail =
    detailText && detailText !== goal.trim() && detailText !== status.trim();
  const participants = participantIds.map(id => ({
    id,
    agent: agents.find(candidate => candidate.key === id),
  }));
  const DetailsIcon = viewState === 'summary' ? ChevronDown : ChevronUp;
  const isWorkspace = object.kind === 'agent-workspace';
  const TypeIcon = isWorkspace ? Layers : ClipboardList;
  const participantsVisible = participantsPreference.visible !== false;
  const identity =
    participants.length === 1 ? participants[0].agent?.identity : undefined;
  // The feed supplies published Agent art, never a preview URL for private results.
  const showThumbnail =
    participantsVisible &&
    viewState === 'summary' &&
    !grid &&
    width >= 360 &&
    fontScale <= 1.3 &&
    identity?.avatarKind === 'agent-image';
  const agentNodes = participants.map(({ id, agent }) => (
    <MiaoTaskAgent
      key={id}
      agentId={id}
      agent={agent}
      palette={palette}
      language={language}
      size={showThumbnail ? 104 : grid ? 26 : 30}
      thumbnail={showThumbnail}
      header
      gridHeader={grid}
      showName
      constrainName
    />
  ));
  // Legacy single-task cards only supply navigation. Inline states require an
  // explicit renderer so their tap/swipe can never reveal an empty body.
  const inlineStatesAvailable = Boolean(renderState);
  const participantsGestureEnabled =
    inlineStatesAvailable && participantsVisible;
  const detailsGestureEnabled =
    inlineStatesAvailable && detailsPreference.visible !== false;
  // The PDF's disclosure expands the current result in this same card. The
  // participant count is the separate entry into S1.
  const showDetailsAction = detailsGestureEnabled || viewState !== 'summary';
  const detailsActionLabel =
    viewState === 'agents'
      ? textFor(language, '收起 Agent', 'Collapse Agents')
      : viewState === 'detail'
      ? textFor(language, '收起详情', 'Collapse details')
      : detailsPreference.label ||
        textFor(language, '展开详情', 'Expand details');
  const controlScale = (scale = 1) =>
    Math.max(0.8, Math.min(1.3, scale * miaoButtonScale));
  const participantsScale = controlScale(participantsPreference.sizeScale);
  const detailsScale = controlScale(detailsPreference.sizeScale);
  const controlStyle = (scale: number) => ({
    minHeight: Math.max(
      workspaceTokens.minTouch,
      workspaceTokens.minTouch * scale,
    ),
    minWidth: Math.max(
      workspaceTokens.minTouch,
      workspaceTokens.minTouch * scale,
    ),
    paddingHorizontal: spaces.space8 * scale,
    paddingVertical: spaces.space4 * scale,
    borderRadius: uiPreferences?.surfaces.miao.buttonRadius ?? radii.radius12,
  });
  const taskStatus = (
    <Text
      testID="miao-task-status"
      style={[
        s.status,
        {
          color: failed ? palette.rose : palette.secondaryText,
          fontSize: uiFontSize(uiPreferences, fontSizes.size12),
          lineHeight: uiFontSize(uiPreferences, lineHeights.size12),
        },
      ]}
    >
      {status}
    </Text>
  );
  const transitionState = (
    next: MiaoCardViewState,
    animationMs: number,
    reduced: boolean,
  ) => {
    if (!reduced) {
      // Resize in place while the content layer is settling under the finger.
      LayoutAnimation.configureNext({
        duration: animationMs,
        create: {
          type: LayoutAnimation.Types.easeInEaseOut,
          property: LayoutAnimation.Properties.opacity,
        },
        update: { type: LayoutAnimation.Types.easeInEaseOut },
        delete: {
          type: LayoutAnimation.Types.easeInEaseOut,
          property: LayoutAnimation.Properties.opacity,
        },
      });
    }
    setViewState(next);
  };
  const { pan, translation, suppressPressUntil, settle } = useMiaoCardGesture({
    enabled:
      active &&
      ((participantsGestureEnabled && participantsGesture.enabled) ||
        (detailsGestureEnabled && detailsGesture.enabled)),
    cardId: `${object.kind}:${object.id}`,
    width,
    reduceMotion,
    settings: {
      viewState,
      participants: participantsGesture,
      details: detailsGesture,
      participantsVisible: participantsGestureEnabled,
      detailsVisible: detailsGestureEnabled,
    },
    onCommit: transitionState,
  });
  const contentTranslation = useAnimatedStyle(() => ({
    transform: [{ translateX: translation.value }],
  }));
  const animateState = (next: MiaoCardViewState, duration: number) => {
    transitionState(next, duration, reduceMotion);
    scheduleOnUI(settle, reduceMotion, duration);
  };
  const stateContent =
    viewState === 'summary' ? children : renderState?.(viewState);
  const participantAction =
    participants.length && participantsGestureEnabled ? (
      <Pressable
        key="participants"
        testID="miao-card-participants-action"
        accessible
        accessibilityRole="button"
        accessibilityLabel={
          participantsPreference.label || `查看 ${participants.length} 个 Agent`
        }
        accessibilityState={{ expanded: viewState === 'agents' }}
        hitSlop={spaces.space8}
        onPress={event => {
          event.stopPropagation();
          if (!reduceMotion)
            LayoutAnimation.configureNext(
              LayoutAnimation.Presets.easeInEaseOut,
            );
          setViewState(viewState === 'agents' ? 'summary' : 'agents');
          scheduleOnUI(settle, reduceMotion);
        }}
        style={[s.agentCount, controlStyle(participantsScale)]}
      >
        {participantsPreference.icon ? (
          <Text
            accessible={false}
            numberOfLines={1}
            style={{
              color: palette.secondaryText,
              fontSize:
                uiFontSize(uiPreferences, fontSizes.size14) * participantsScale,
              maxWidth: 32 * participantsScale,
            }}
          >
            {participantsPreference.icon}
          </Text>
        ) : null}
        <Text
          style={[
            s.agentCountText,
            {
              color: palette.secondaryText,
              fontSize:
                uiFontSize(uiPreferences, fontSizes.size11) * participantsScale,
              lineHeight:
                uiFontSize(uiPreferences, lineHeights.size11) *
                participantsScale,
            },
          ]}
        >
          {participantsPreference.label || `${participants.length} 个 Agent`}
        </Text>
      </Pressable>
    ) : null;
  const detailsAction = showDetailsAction ? (
    <Pressable
      key="details"
      testID="miao-card-details-action"
      accessible
      accessibilityRole="button"
      accessibilityLabel={detailsActionLabel}
      accessibilityState={{ expanded: viewState === 'detail' }}
      onPress={event => {
        event.stopPropagation();
        animateState(
          viewState === 'summary' ? 'detail' : 'summary',
          detailsGesture.animationMs,
        );
      }}
      style={[s.agentCount, controlStyle(detailsScale)]}
    >
      {detailsPreference.icon ? (
        <Text
          accessible={false}
          numberOfLines={1}
          style={{
            color: palette.secondaryText,
            fontSize:
              uiFontSize(uiPreferences, fontSizes.size14) * detailsScale,
            maxWidth: 32 * detailsScale,
          }}
        >
          {detailsPreference.icon}
        </Text>
      ) : (
        <DetailsIcon
          color={palette.secondaryText}
          size={16 * detailsScale}
          strokeWidth={1.6}
        />
      )}
      <Text
        style={[
          s.agentCountText,
          {
            color: palette.secondaryText,
            fontSize:
              uiFontSize(uiPreferences, fontSizes.size11) * detailsScale,
            lineHeight:
              uiFontSize(uiPreferences, lineHeights.size11) * detailsScale,
          },
        ]}
      >
        {detailsActionLabel}
      </Text>
    </Pressable>
  ) : null;
  const pressCard = () => {
    if (Date.now() < suppressPressUntil.value) return;
    if (!inlineStatesAvailable) {
      onOpen();
      return;
    }
    // A summary tap expands S2 in place. The content menu retains the
    // explicit full-workspace action; reading S1/S2 never navigates.
    if (viewState === 'summary' && detailsGestureEnabled)
      animateState('detail', detailsGesture.animationMs);
  };
  const title = (
    <Text
      accessible={!inlineStatesAvailable}
      numberOfLines={grid ? 5 : 3}
      style={[
        s.description,
        {
          color: palette.text,
          fontSize: uiFontSize(
            uiPreferences,
            grid ? fontSizes.size15 : fontSizes.size17,
          ),
          lineHeight: uiFontSize(
            uiPreferences,
            grid ? lineHeights.size15 : lineHeights.size17,
          ),
        },
      ]}
    >
      {highlightTaskNumbers(goal)}
    </Text>
  );
  const card = (
    <View
      testID="miao-card-gesture-surface"
      style={[
        s.shadow,
        grid && s.grid,
        {
          shadowColor: palette.shadow,
          backgroundColor: palette.surface,
          borderRadius: resolvedCardRadius,
        },
      ]}
    >
      <AIContextActions
        {...assistActions}
        ref={assistSurface}
        accessible={!inlineStatesAvailable && !footerAction}
        object={object}
        palette={palette}
        language={language}
        onOpen={onOpen}
        openLabel={openLabel}
        onPressOverride={pressCard}
        style={[
          s.card,
          grid && s.gridCard,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            borderRadius: resolvedCardRadius,
          },
        ]}
      >
        {participantsSlot === 'topRight' && participantAction ? (
          <View testID="miao-card-top-right-actions" style={s.topRightActions}>
            {participantAction}
          </View>
        ) : null}
        <View testID="miao-card-agent-header" style={s.summary}>
          <View style={s.copy}>
            <View style={s.headerRow}>
              <View style={[s.badge, { backgroundColor: palette.soft }]}>
                <TypeIcon
                  accessible={false}
                  size={fontSizes.size14}
                  color={palette.text}
                  strokeWidth={1.8}
                />
                <Text
                  testID="miao-card-type"
                  style={[
                    s.badgeLabel,
                    {
                      color: palette.text,
                      fontSize: uiFontSize(uiPreferences, fontSizes.size12),
                    },
                  ]}
                >
                  {isWorkspace
                    ? textFor(language, '工作区', 'Workspace')
                    : textFor(language, '任务', 'Task')}
                </Text>
              </View>
              <Pressable
                testID="miao-card-content-menu"
                accessible
                accessibilityRole="button"
                accessibilityLabel={
                  isWorkspace
                    ? textFor(
                        language,
                        '更多协作操作',
                        'More collaboration actions',
                      )
                    : textFor(language, '更多任务操作', 'More task actions')
                }
                onPress={event => {
                  event.stopPropagation();
                  if (Date.now() < suppressPressUntil.value) return;
                  assistSurface.current?.openMenu();
                }}
                style={s.menuAction}
              >
                <MoreHorizontal
                  accessible={false}
                  color={palette.secondaryText}
                  size={22}
                  strokeWidth={1.6}
                />
              </Pressable>
            </View>
            {participantsVisible &&
            !showThumbnail &&
            participants.length > 0 ? (
              <View style={[s.agentStrip, grid && s.gridAgentStrip]}>
                {agentNodes}
              </View>
            ) : null}
            <Animated.View
              testID="miao-card-animated-content"
              style={[s.body, contentTranslation]}
            >
              {viewState !== 'agents' ? (
                inlineStatesAvailable ? (
                  <Pressable
                    testID="miao-card-title-action"
                    accessible
                    accessibilityLabel={goal}
                    accessibilityRole={
                      viewState === 'summary' && detailsGestureEnabled
                        ? 'button'
                        : 'header'
                    }
                    disabled={viewState !== 'summary' || !detailsGestureEnabled}
                    onPress={event => {
                      event.stopPropagation();
                      pressCard();
                    }}
                    style={s.titleAction}
                  >
                    {title}
                  </Pressable>
                ) : footerAction ? (
                  <Pressable
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel={actions.accessibilityLabel ?? goal}
                    accessibilityHint={openLabel}
                    onPress={event => {
                      event?.stopPropagation();
                      pressCard();
                    }}
                    style={s.titleAction}
                  >
                    {title}
                  </Pressable>
                ) : (
                  title
                )
              ) : null}
              {viewState === 'summary' && showDetail ? (
                <Text
                  numberOfLines={2}
                  style={{
                    color: palette.secondaryText,
                    fontSize: uiFontSize(uiPreferences, fontSizes.size15),
                    lineHeight: uiFontSize(uiPreferences, lineHeights.size15),
                  }}
                >
                  {detailText}
                </Text>
              ) : null}
              {stateContent}
            </Animated.View>
          </View>
          {showThumbnail ? agentNodes : null}
        </View>
        <View style={[s.footer, { gap: actionGap }]}>
          <View style={s.footerMeta}>
            {taskStatus}
            {updatedLabel ? (
              <Text
                testID="miao-card-update-time"
                style={[s.status, { color: palette.secondaryText }]}
              >
                {updatedLabel}
              </Text>
            ) : null}
          </View>
          <View
            testID="miao-card-footer-actions"
            style={[s.footerActions, { gap: actionGap }]}
          >
            {actionOrder.map(id =>
              id === 'miao.taskCard.participants'
                ? participantsSlot !== 'topRight'
                  ? participantAction
                  : null
                : detailsAction,
            )}
          </View>
        </View>
        {footerAction}
      </AIContextActions>
    </View>
  );
  return <GestureDetector gesture={pan}>{card}</GestureDetector>;
}

/**
 * Prototype `task-number`: digits inside the description read larger than the
 * surrounding sentence. Only digit runs are split so ordinary text keeps its
 * exact string form for callers that compare it.
 */
export function highlightTaskNumbers(text: string) {
  const parts = text.split(/(\d+(?:[.,]\d+)*)/g);
  if (parts.length === 1) return text;
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <Text key={`${part}-${index}`} style={s.taskNumber}>
        {part}
      </Text>
    ) : (
      part
    ),
  );
}

const s = StyleSheet.create({
  shadow: {
    shadowOpacity: 0.24,
    shadowRadius: spaces.space8,
    shadowOffset: { width: 0, height: spaces.space4 },
    elevation: 2,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    gap: spaces.space8,
    padding: spaces.space16,
    overflow: 'hidden',
  },
  gridCard: { padding: spaces.space8 },
  grid: { flex: 1, minWidth: 0 },
  summary: {
    flexDirection: 'row',
    gap: spaces.space12,
    alignItems: 'flex-start',
  },
  copy: { flex: 1, minWidth: 0, gap: spaces.space8 },
  body: { gap: spaces.space8 },
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spaces.space8,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spaces.space4,
    flexShrink: 1,
    paddingVertical: spaces.space4,
    paddingHorizontal: spaces.space8,
    borderRadius: radii.radius8,
  },
  badgeLabel: { flexShrink: 1, fontWeight: '600' },
  titleAction: {
    minHeight: workspaceTokens.minTouch,
    justifyContent: 'center',
  },
  menuAction: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: workspaceTokens.minTouch,
    minWidth: workspaceTokens.minTouch,
  },
  footer: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  agentStrip: {
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spaces.space8,
  },
  gridAgentStrip: { gap: spaces.space4 },
  footerMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spaces.space8,
    flexShrink: 1,
  },
  footerActions: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    maxWidth: '100%',
    justifyContent: 'flex-end',
  },
  status: { fontSize: fontSizes.size12, lineHeight: lineHeights.size12 },
  description: { fontWeight: '600' },
  taskNumber: { fontSize: fontSizes.size18, fontWeight: '800' },
  agentCount: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spaces.space4,
    justifyContent: 'center',
    maxWidth: '100%',
  },
  agentCountText: { flexShrink: 1 },
  topRightActions: { alignItems: 'flex-end', alignSelf: 'stretch' },
});
