import React from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Reanimated from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { ConversationActionsSheet } from './ConversationActionsSheet';
import { ThreadListContent } from './thread-list/ThreadListContent';
import { ThreadListHeader } from './thread-list/ThreadListHeader';
import type { ThreadRowAccents } from './thread-list/ThreadListRow';
import { threadListStyles as s } from './thread-list/threadListStyles';
import type { ThreadListScreenProps } from './thread-list/threadListTypes';
import { useThreadListDisplay } from './thread-list/useThreadListDisplay';
import {
  ThreadListPullCue,
  useThreadListGestures,
} from './thread-list/useThreadListGestures';
import { useThreadListState } from './thread-list/useThreadListState';

const tabColors = {
  v6BadgeText: '#092f32',
  v6Selected: '#3a4257',
  xunChatBadge: '#00c7cb',
  xunTasksBadge: '#00c7cb',
  xunInactiveBadge: '#cddfe4',
  xunBadgeText: '#151720',
};

const rowAccents: ThreadRowAccents = {
  v6BadgeText: '#092f32',
  xunUnread: '#ff484f',
  xunPinnedBackground: '#e7ebf2',
  ...StyleSheet.create({
    xunPinned: { backgroundColor: '#e7ebf2' },
    xunThreadMain: {
      gap: 0,
      borderBottomColor: '#d4dde5',
      borderBottomWidth: 1,
      paddingBottom: 17,
    },
    xunTimeColor: { color: '#727272' },
  }),
};

const xunSearchIcon = (
  <Svg height={20} viewBox="0 0 24 24" width={20}>
    <Circle
      cx={10}
      cy={10}
      fill="none"
      r={6}
      stroke="#a5b7bd"
      strokeWidth={1.9}
    />
    <Path
      d="m15 15 5 5"
      fill="none"
      stroke="#a5b7bd"
      strokeLinecap="round"
      strokeWidth={1.9}
    />
  </Svg>
);

export function ThreadListScreen(props: ThreadListScreenProps) {
  const { language } = props;
  const display = useThreadListDisplay(props, tabColors);
  const state = useThreadListState(props);
  const gestures = useThreadListGestures(props, state, display);
  const { colors, pageBackground } = display;
  const { active, sheet } = state;
  const { pageGesture, shifted, reduceMotion } = gestures;

  const content = (
    <View
      testID="messages-pull-surface"
      style={[s.screen, { backgroundColor: pageBackground }]}
    >
      <Reanimated.View
        testID="messages-pull-translation"
        style={[s.screen, { backgroundColor: pageBackground }, shifted]}
      >
        <ThreadListHeader
          display={display}
          xunSearchIcon={xunSearchIcon}
          language={language}
          uiPreferences={props.uiPreferences}
          selectedMessageTab={props.selectedMessageTab}
          onSelectMessageTab={props.onSelectMessageTab}
          onOpenSearch={props.onOpenSearch}
          onOpenSecondFloor={props.onOpenSecondFloor}
          onOpenMessageActions={props.onOpenMessageActions}
          openFromControl={gestures.openFromControl}
          supportedEntranceGesture={gestures.supportedEntranceGesture}
          unread={state.unread}
        />
        <ThreadListContent
          screen={props}
          display={display}
          state={state}
          gestures={gestures}
          accents={rowAccents}
        />
        <ThreadListPullCue
          gestures={gestures}
          colors={colors}
          language={language}
        />
      </Reanimated.View>
      {active && sheet ? (
        <ConversationActionsSheet
          {...sheet}
          language={language}
          palette={colors}
          reduceMotion={reduceMotion}
        />
      ) : null}
    </View>
  );
  return <GestureDetector gesture={pageGesture}>{content}</GestureDetector>;
}
