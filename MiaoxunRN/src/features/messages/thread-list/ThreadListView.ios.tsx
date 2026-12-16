import React from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { threadListNative } from '../../../services/native/threadList';
import { useThreadListBridge } from './threadListBridge';
import {
  ThreadListView as RNThreadListView,
  type ThreadListViewProps,
} from './ThreadListView.tsx';

export type { ThreadListViewProps };

function SwiftThreadListView(props: ThreadListViewProps) {
  // Only resolve the Fabric host in a build explicitly running the pilot.
  const NativeThreadList = (
    require('../../../services/native/MiaoxunThreadListNativeComponent') as typeof import('../../../services/native/MiaoxunThreadListNativeComponent')
  ).default;
  const { instanceId, onReady } = useThreadListBridge(props);
  return (
    <View style={props.style}>
      <GestureDetector gesture={props.scrollGesture}>
        <NativeThreadList
          style={StyleSheet.absoluteFill}
          instanceId={instanceId}
          updatesPaused={!props.active}
          onReady={event => onReady(event.nativeEvent.instanceId)}
        />
      </GestureDetector>
      {!props.rows.length && props.ListEmptyComponent}
    </View>
  );
}

export function ThreadListView(props: ThreadListViewProps) {
  return threadListNative.enabled ? (
    <SwiftThreadListView {...props} />
  ) : (
    <RNThreadListView {...props} />
  );
}
