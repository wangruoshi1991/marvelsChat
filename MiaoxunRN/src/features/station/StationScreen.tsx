import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { choose } from '../../shared/dialog';
import {
  GestureDetector,
  GestureStateManager,
  usePanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { ChevronLeft, MoreHorizontal } from 'lucide-react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { displayText, textFor } from '../../shared/i18n';
import type { Avatar3DBootstrapDTO } from '../../models/api';
import { styles } from '../../shared/styles';
import { ThemeColors } from '../../shared/theme';
import { PageGradient } from '../../shared/PageGradient';
import { useAIAssist } from '../assist';
import type { UserAvatarRenderer } from '../messages';
import type { Language } from '../../models/language';
import type { useMiaoxunSession } from '../session';
import { MiaoPointsScreen } from './MiaoPointsScreen';
import {
  STATION_COLLAPSE_SCROLL_DISTANCE,
  STATION_EXPAND_SCROLL_DISTANCE,
  StationProfileHeader,
  StationTabs,
} from './StationHeader';
import { StationAvatarSpace } from './StationAvatarSpace';
import { StationPanel } from './StationPanels';
import {
  profileIdentityTags,
  stationDisplayRegionLabel,
} from './stationProfileIdentity';
import { resolveStationColors } from './stationTheme';
import type { StationContentEntry, StationPage } from './stationTypes';
import type { AgentWorkspace } from '../../models/agentWorkspace';
import { SiteBuilder } from './SiteBuilder';
import type { AITaskDTO } from '../../models/aiTask';
import { Header } from '../../shared/ui';
import { WorkspaceButton } from '../../shared/workspaceUi';
import { CreationHistory } from './CreationHistory';
import { PersonalManagement } from './PersonalManagement';
import { useAndroidEscape } from '../../shared/overlay/useAndroidEscape';
import type { SecondFloorTool } from '../second-floor';
import { fontSizes, spaces, workspaceTokens } from '../../shared/theme/tokens';
import { useAvatar3d } from './useAvatar3d';

type HeaderPoint = { x: number; y: number };

export type StationAvatar3dRequest = {
  initialBootstrap: Avatar3DBootstrapDTO;
  onChanged: () => void;
  onSelectModel: (modelId: string) => void;
};

export function StationScreen({
  active = true,
  pollAvatar3d = active,
  palette,
  language,
  session,
  selectedStationTab: page,
  onSelectStationTab,
  onOpenWorkspace,
  onOpenSiteTask,
  onOpenTool,
  renderUserAvatar,
  onOpenLocation,
  onOpenProfileEdit,
  onOpenAvatar3d,
  onOpenStationContent,
  onOpenOutfit,
  onCopyFriendCode,
  onOpenQRCode,
  onOpenAgentThread,
  onActionMessage,
  onActionError,
}: {
  active?: boolean;
  pollAvatar3d?: boolean;
  palette: ThemeColors;
  language: Language;
  session: ReturnType<typeof useMiaoxunSession>;
  selectedStationTab: StationPage;
  onOpenSiteTask: (task: AITaskDTO) => void;
  onOpenWorkspace: (workspace: AgentWorkspace) => void;
  onSelectStationTab: (tab: StationPage) => void;
  onOpenTool?: (tool: SecondFloorTool) => void;
  renderUserAvatar: UserAvatarRenderer;
  onOpenLocation: () => void;
  onOpenProfileEdit?: () => void;
  onOpenAvatar3d: (request: StationAvatar3dRequest) => void;
  onOpenStationContent: (entry: StationContentEntry) => void;
  onOpenOutfit: () => void;
  onCopyFriendCode: () => void;
  onOpenQRCode: (restoreFocus?: () => void) => void;
  onOpenAgentThread: (agentId: string) => void;
  onActionMessage: (message: string) => void;
  onActionError: (error: unknown) => void;
}) {
  const { isActive: isAssistActive } = useAIAssist();
  const home = page === 'home';
  const timeline = page === 'timeline';
  const creations = page === 'creations';
  const builder = page === 'builder';
  const inStation = !home && !creations && !builder;
  const [builderVisited, setBuilderVisited] = useState(builder);
  if (builder && !builderVisited) setBuilderVisited(true);
  const [visited, setVisited] = useState(inStation);
  if (inStation && !visited) setVisited(true);
  const selectedStationTab = page === 'agents' ? 'agents' : 'posts';
  const backToMe = () => onSelectStationTab(builder ? 'creations' : 'home');
  useAndroidEscape(active && !home && !isAssistActive, backToMe);
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const [isPointsOpen, setIsPointsOpen] = useState(false);
  const [selectedAvatar3dModelId, setSelectedAvatar3dModelId] = useState<
    string | null
  >(null);
  const avatar3d = useAvatar3d(session.token, pollAvatar3d);
  const refreshAvatar3d = avatar3d.refresh;

  const handleAvatar3dChanged = useCallback(() => {
    refreshAvatar3d().catch(() => undefined);
  }, [refreshAvatar3d]);

  const openAvatar3d = useCallback(() => {
    if (avatar3d.status !== 'ready' || !avatar3d.bootstrap) {
      onActionMessage(
        avatar3d.errorMessage ||
          textFor(
            language,
            '3D建模服务当前不可用',
            '3D service is unavailable',
          ),
      );
      return;
    }
    onOpenAvatar3d({
      initialBootstrap: avatar3d.bootstrap,
      onChanged: handleAvatar3dChanged,
      onSelectModel: setSelectedAvatar3dModelId,
    });
  }, [
    avatar3d.bootstrap,
    avatar3d.errorMessage,
    avatar3d.status,
    handleAvatar3dChanged,
    language,
    onActionMessage,
    onOpenAvatar3d,
  ]);

  // The full station keeps its QR and profile actions after opening from Me.
  const overflowButton = useRef<View>(null);
  const openStationOverflow = () => {
    choose({
      title: textFor(language, '小站', 'Station'),
      buttons: [
        {
          text: textFor(language, '我的二维码', 'My QR code'),
          onPress: () =>
            onOpenQRCode(() => {
              if (overflowButton.current)
                AccessibilityInfo.sendAccessibilityEvent(
                  overflowButton.current,
                  'focus',
                );
            }),
        },
        {
          text: textFor(language, '编辑小站资料', 'Edit station profile'),
          onPress: onOpenProfileEdit,
        },
        { text: textFor(language, '取消', 'Cancel'), style: 'cancel' },
      ],
    });
  };

  // Keep profile geometry continuous while the panel scrolls. The header is a
  // sibling of the clipped panel viewport, so its changing height cannot
  // move a native sticky-header wrapper over the list.
  const collapseProgress = useSharedValue(0);
  const collapsed = useSharedValue(false);
  const panelScrollOffset = useSharedValue(0);
  const [profileCollapsed, setProfileCollapsed] = useState(false);
  const panelScrollRef = useAnimatedRef<ScrollView>();
  const panelContentHeight = useSharedValue(0);
  const panelViewportHeight = useSharedValue(windowHeight);
  const postsOffset = useDerivedValue(() =>
    timeline
      ? panelScrollOffset.value
      : Math.max(
          0,
          panelScrollOffset.value -
            collapseProgress.value * STATION_COLLAPSE_SCROLL_DISTANCE,
        ),
  );
  const measuredPanelViewportHeight = useRef<number | null>(null);
  const profileHeaderHeight = useRef<number | null>(null);
  const panelGeometryInitialized = useRef(false);
  // Reserve the gesture range before native layout callbacks arrive. On a
  // short or empty panel iOS can defer one of the initial onLayout events;
  // starting at zero would leave the ScrollView with no scrollable extent and
  // make the profile appear non-interactive until another layout occurs.
  const initialPanelContentHeight =
    windowHeight + STATION_COLLAPSE_SCROLL_DISTANCE;
  const stablePanelContentHeightRef = useRef(initialPanelContentHeight);
  const [stablePanelContentHeight, setStablePanelContentHeight] = useState(
    initialPanelContentHeight,
  );
  const updateStablePanelContentHeight = useCallback(() => {
    if (
      measuredPanelViewportHeight.current === null ||
      profileHeaderHeight.current === null ||
      (panelGeometryInitialized.current && collapseProgress.value > 0.001)
    ) {
      return;
    }
    const maximumViewportHeight =
      measuredPanelViewportHeight.current +
      Math.max(profileHeaderHeight.current - 64, 0);
    const nextHeight = maximumViewportHeight + STATION_COLLAPSE_SCROLL_DISTANCE;
    panelGeometryInitialized.current = true;
    if (Math.abs(nextHeight - stablePanelContentHeightRef.current) <= 1) return;
    stablePanelContentHeightRef.current = nextHeight;
    setStablePanelContentHeight(nextHeight);
  }, [collapseProgress]);
  const measuredWindowSize = useRef({
    height: windowHeight,
    width: windowWidth,
  });
  useLayoutEffect(() => {
    if (
      measuredWindowSize.current.height === windowHeight &&
      measuredWindowSize.current.width === windowWidth
    ) {
      return;
    }
    const collapsedHeightOnlyResize =
      measuredWindowSize.current.width === windowWidth &&
      collapseProgress.value === 1;
    measuredWindowSize.current = { height: windowHeight, width: windowWidth };
    measuredPanelViewportHeight.current = null;
    // A collapsed card stays 64pt when only the window height changes. Its
    // unchanged frame will not emit another native onLayout event.
    profileHeaderHeight.current = collapsedHeightOnlyResize ? 64 : null;
    panelGeometryInitialized.current = false;
    const fallbackHeight = windowHeight + STATION_COLLAPSE_SCROLL_DISTANCE;
    stablePanelContentHeightRef.current = fallbackHeight;
    setStablePanelContentHeight(fallbackHeight);
  }, [collapseProgress, windowHeight, windowWidth]);
  const applyPanelScrollPosition = useCallback(
    (position: number) => {
      'worklet';
      const y = Number.isFinite(position) ? Math.max(position, 0) : 0;
      panelScrollOffset.value = y;
      collapseProgress.value = Math.min(
        y / STATION_COLLAPSE_SCROLL_DISTANCE,
        1,
      );
      const isCollapsed = collapsed.value
        ? y > STATION_EXPAND_SCROLL_DISTANCE
        : y >= STATION_COLLAPSE_SCROLL_DISTANCE;
      if (isCollapsed !== collapsed.value) {
        collapsed.value = isCollapsed;
        scheduleOnRN(setProfileCollapsed, isCollapsed);
      }
    },
    [collapseProgress, collapsed, panelScrollOffset],
  );
  const handleScroll = useAnimatedScrollHandler(event => {
    'worklet';
    if (timeline) panelScrollOffset.value = Math.max(0, event.contentOffset.y);
    else applyPanelScrollPosition(event.contentOffset.y);
  });
  const spacerStyle = useAnimatedStyle(() => ({
    height: collapseProgress.value * STATION_COLLAPSE_SCROLL_DISTANCE,
  }));
  const getPanelMaxOffset = useCallback(() => {
    'worklet';
    // The content container always reserves this much room for the profile
    // gesture. Layout and content-size events can arrive in either order while
    // the header changes the viewport, so preserve the minimum range and the
    // current native offset until its next scroll event reconciles the value.
    return Math.max(
      panelContentHeight.value - panelViewportHeight.value,
      STATION_COLLAPSE_SCROLL_DISTANCE,
      panelScrollOffset.value,
    );
  }, [panelContentHeight, panelScrollOffset, panelViewportHeight]);
  const headerTouchStart = useSharedValue<HeaderPoint | null>(null);
  const headerActivationY = useSharedValue<number | null>(null);
  const headerDrag = useSharedValue<{
    activationY: number;
    offset: number;
    dy: number;
  } | null>(null);
  const headerDragOffset = (origin: number, dy: number) => {
    'worklet';
    return Math.min(getPanelMaxOffset(), Math.max(0, origin - dy));
  };
  const headerVerticalGesture = usePanGesture({
    testID: 'station-header-vertical-drag',
    enabled: active && inStation && !timeline && !isAssistActive,
    manualActivation: true,
    activeOffsetY: [-8, 8],
    averageTouches: true,
    onBegin: event => {
      'worklet';
      headerTouchStart.value = { x: event.absoluteX, y: event.absoluteY };
    },
    onTouchesMove: event => {
      'worklet';
      const start = headerTouchStart.value;
      const touch = event.allTouches[0];
      if (!start || !touch || headerActivationY.value !== null) return;
      const dx = touch.absoluteX - start.x;
      const dy = touch.absoluteY - start.y;
      // The fixed header drives the panel's native offset when the move is
      // clearly vertical and the panel has room to move in that direction.
      if (
        Math.abs(dy) > Math.abs(dx) * 1.4 &&
        ((dy < -8 && panelScrollOffset.value < getPanelMaxOffset()) ||
          (dy > 8 && panelScrollOffset.value > 0))
      ) {
        headerActivationY.value = touch.absoluteY;
        GestureStateManager.activate(event.handlerTag);
      }
    },
    onActivate: () => {
      'worklet';
      const activationY = headerActivationY.value;
      if (activationY === null) return;
      headerDrag.value = {
        activationY,
        offset: panelScrollOffset.value,
        dy: 0,
      };
    },
    onUpdate: event => {
      'worklet';
      const drag = headerDrag.value;
      if (!drag) return;
      const dy = event.absoluteY - drag.activationY;
      headerDrag.value = { ...drag, dy };
      const offset = headerDragOffset(drag.offset, dy);
      applyPanelScrollPosition(offset);
      scrollTo(panelScrollRef, 0, offset, false);
    },
    onDeactivate: event => {
      'worklet';
      const drag = headerDrag.value;
      if (!drag) return;
      const offset = event.canceled
        ? panelScrollOffset.value
        : headerDragOffset(drag.offset, drag.dy);
      scrollTo(panelScrollRef, 0, offset, !event.canceled);
    },
    onFinalize: () => {
      'worklet';
      headerTouchStart.value = null;
      headerActivationY.value = null;
      headerDrag.value = null;
    },
  });

  const stationColors = resolveStationColors(palette);
  const isDark = stationColors.isV6 || session.appearance === 'dark';
  const isPanelActive = active && inStation && !isPointsOpen;

  // Presence stays in the session model; its station entry awaits a final design location.

  // Legacy light mode retains its gradient; V6 uses the supplied page color.
  const showPageGradient = stationColors.isLight && !stationColors.isV6;
  const stationBackground = showPageGradient
    ? 'transparent'
    : stationColors.background;
  // Keep the fixed card and switch aligned with the root-page horizontal wash.
  const stationTopBackground = showPageGradient
    ? 'transparent'
    : stationColors.background;

  const station = (
    <View
      testID="me-station-details"
      pointerEvents={inStation ? 'auto' : 'none'}
      accessibilityElementsHidden={!inStation}
      importantForAccessibility={inStation ? 'auto' : 'no-hide-descendants'}
      onAccessibilityEscape={backToMe}
      style={[
        styles.screen,
        { backgroundColor: stationBackground },
        !inStation && meStyles.hidden,
      ]}
    >
      <GestureDetector gesture={headerVerticalGesture}>
        <View
          testID="station-top-header"
          style={[
            styles.stationTopContent,
            { backgroundColor: stationTopBackground },
          ]}
        >
          {showPageGradient ? (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <PageGradient verticalFade={false} />
            </View>
          ) : null}
          <View style={styles.stationOverflowRow}>
            <Pressable
              testID="me-back"
              accessibilityRole="button"
              accessibilityLabel={textFor(language, '返回我', 'Back to Me')}
              style={meStyles.back}
              onPress={backToMe}
            >
              <ChevronLeft
                color={stationColors.secondaryText}
                size={fontSizes.size24}
              />
            </Pressable>
            <Pressable
              ref={overflowButton}
              accessibilityLabel={textFor(language, '更多', 'More')}
              accessibilityRole="button"
              hitSlop={10}
              onPress={openStationOverflow}
              testID="station-overflow"
            >
              <MoreHorizontal
                color={stationColors.secondaryText}
                size={24}
                strokeWidth={2.6}
              />
            </Pressable>
          </View>
          <View
            onLayout={event => {
              const height = event.nativeEvent.layout.height;
              if (Number.isFinite(height) && height > 0) {
                profileHeaderHeight.current = height;
                updateStablePanelContentHeight();
              }
            }}
            testID="station-profile-measure"
            style={timeline && meStyles.hidden}
          >
            <StationProfileHeader
              collapsed={profileCollapsed}
              collapseProgress={collapseProgress}
              stage={
                <StationAvatarSpace
                  active={isPanelActive && !timeline}
                  embedded
                  palette={palette}
                  language={language}
                  token={session.token}
                  avatar3d={avatar3d.bootstrap}
                  avatar3dStatus={avatar3d.status}
                  avatar3dError={avatar3d.errorMessage}
                  selectedModelId={selectedAvatar3dModelId}
                  onOpenGenerator={openAvatar3d}
                  onOpenCoreAgent={() => onOpenAgentThread('model-3d')}
                  onOpenOotd={onOpenOutfit}
                  onOpenDiary={() =>
                    onOpenStationContent({ type: 'create', kind: 'diary' })
                  }
                  onOpenAgents={() => onSelectStationTab('agents')}
                  onOpenCallable={() => onSelectStationTab('agents')}
                />
              }
              palette={palette}
              language={language}
              nickname={displayText(language, session.profile.nickname)}
              friendCode={session.user?.friendCode}
              avatarText={session.profile.avatarText}
              avatarConfig={session.profile.avatarConfig}
              bio={displayText(language, session.profile.bio)}
              identityTags={profileIdentityTags(session.profile, language)}
              presenceStatus={
                session.user?.presenceMode === 'online' ? 'online' : 'offline'
              }
              locationLabel={stationDisplayRegionLabel(session.profile)}
              renderUserAvatar={renderUserAvatar}
              onCopyFriendCode={onCopyFriendCode}
              onOpenLocation={onOpenLocation}
            />
          </View>
          {timeline ? null : (
            <StationTabs
              palette={palette}
              language={language}
              value={selectedStationTab}
              onChange={onSelectStationTab}
            />
          )}
        </View>
      </GestureDetector>
      <Animated.ScrollView
        ref={panelScrollRef}
        // The screen already sits inside the app's safe-area view. Automatic
        // inset adjustment would add the status-bar inset a second time and
        // shift the page under the dynamic island.
        contentInsetAdjustmentBehavior="never"
        // A panel with no posts or agents still needs a small scroll range so
        // the profile card can collapse. The space is intentionally empty;
        // it represents the missing content state rather than fake records.
        contentContainerStyle={[
          styles.stationScrollContent,
          !timeline && { minHeight: stablePanelContentHeight },
        ]}
        onLayout={event => {
          const height = event.nativeEvent.layout.height;
          if (Number.isFinite(height) && height > 0) {
            panelViewportHeight.value = height;
            measuredPanelViewportHeight.current = height;
            updateStablePanelContentHeight();
          }
        }}
        onContentSizeChange={(_width, height) => {
          panelContentHeight.value = height;
        }}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        alwaysBounceVertical
        scrollEnabled={!isAssistActive}
        style={styles.stationPanelScroll}
        testID={`station-panel-scroll-${selectedStationTab}`}
      >
        <Animated.View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={timeline ? meStyles.hidden : spacerStyle}
          testID="station-collapse-spacer"
        />
        <View
          collapsable={false}
          style={styles.stationPanelWrap}
          testID="station-panel-wrap"
        >
          <StationPanel
            active={isPanelActive}
            mediaViewport={{ offset: postsOffset, height: panelViewportHeight }}
            palette={palette}
            language={language}
            selectedTab={selectedStationTab}
            token={session.token}
            profile={session.profile}
            renderUserAvatar={renderUserAvatar}
            stationContent={session.stationContent}
            agents={session.agents}
            ownedAgents={session.ownedAgents}
            products={session.products}
            entitlements={session.entitlements}
            catalogRevision={session.catalogRevision}
            onOpenAgentThread={onOpenAgentThread}
            onSetAgentEnabled={session.setAgentEnabled}
            onOpenDiaryDetail={id =>
              onOpenStationContent({
                type: 'detail',
                target: { kind: 'diary', id },
              })
            }
            onDeletePost={session.deleteStationPost}
            onSetStationPostInteraction={session.setStationPostInteraction}
            onActionMessage={onActionMessage}
            onActionError={onActionError}
          />
        </View>
      </Animated.ScrollView>
      <Modal
        animationType="slide"
        presentationStyle="fullScreen"
        visible={isPointsOpen}
        onRequestClose={() => setIsPointsOpen(false)}
      >
        <SafeAreaProvider>
          <SafeAreaView
            edges={['top', 'bottom']}
            style={[
              styles.safeArea,
              { backgroundColor: stationColors.surface },
            ]}
          >
            <MiaoPointsScreen
              palette={palette}
              language={language}
              isDark={isDark}
              miaoPoints={session.profile.miaoPoints}
              onBack={() => setIsPointsOpen(false)}
              onLoadEntries={session.listMiaoPointLedger}
            />
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </View>
  );
  return (
    <>
      {onOpenTool && onOpenProfileEdit ? (
        <PersonalManagement
          visible={home}
          session={session}
          onNavigate={onSelectStationTab}
          onOpenStationContent={onOpenStationContent}
          onActionMessage={onActionMessage}
          onOpenProfileEdit={onOpenProfileEdit}
          onOpenAvatar3d={openAvatar3d}
          onOpenQRCode={onOpenQRCode}
          onOpenTool={onOpenTool}
        />
      ) : null}
      {visited ? station : null}
      {creations ? (
        <CreationHistory
          active={active}
          token={session.token}
          language={language}
          palette={palette}
          stationContent={session.stationContent}
          onRefreshStationContent={session.refreshStationContent}
          onOpenWorkspace={onOpenWorkspace}
          onBack={backToMe}
        >
          <WorkspaceButton
            testID="open-site-builder"
            label={textFor(language, '建站与草稿', 'Site builder and drafts')}
            palette={palette}
            disabled={
              !active ||
              !session.user?.id ||
              session.user.id !== session.profile.userId
            }
            onPress={() => onSelectStationTab('builder')}
          />
        </CreationHistory>
      ) : null}
      {builderVisited &&
      session.user?.id &&
      session.user.id === session.profile.userId ? (
        <View
          style={builder ? styles.screen : meStyles.hidden}
          onAccessibilityEscape={backToMe}
        >
          <Header
            title={textFor(language, '建站与草稿', 'Site builder and drafts')}
            palette={palette}
            onBack={backToMe}
            backAccessibilityLabel={textFor(
              language,
              '返回我的成果',
              'Back to my outcomes',
            )}
          />
          <ScrollView
            contentContainerStyle={meStyles.builder}
            keyboardShouldPersistTaps="handled"
          >
            <SiteBuilder
              active={active && builder}
              token={session.token}
              profile={session.profile}
              readiness={session.agentReadiness['site-builder']}
              siteDrafts={session.stationContent.siteDrafts}
              language={language}
              palette={palette}
              onActionMessage={onActionMessage}
              onCreateDraft={session.createStationSiteDraft}
              onRefreshTaskArtifacts={() =>
                session.refreshBootstrap(session.token, false)
              }
              onOpenTask={onOpenSiteTask}
            />
          </ScrollView>
        </View>
      ) : null}
    </>
  );
}

const meStyles = StyleSheet.create({
  hidden: { display: 'none' },
  builder: { padding: spaces.space16, paddingBottom: spaces.space32 },
  back: {
    marginRight: 'auto',
    minWidth: workspaceTokens.minTouch,
    minHeight: workspaceTokens.minTouch,
    justifyContent: 'center',
  },
});
