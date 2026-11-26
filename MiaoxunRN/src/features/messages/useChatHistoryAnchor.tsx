import React, { createContext, useCallback, useContext, useRef } from 'react';
import {
  View,
  type FlatList,
  type FlatListProps,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import type { ChatTimelineItem } from './chatTimeline';

type Cell = { y: number; height: number };
type CellListener = (key: string, event: LayoutChangeEvent) => void;

export const ChatHistoryLayout = createContext<CellListener | undefined>(
  undefined,
);

export const ChatHistoryCell: NonNullable<
  FlatListProps<ChatTimelineItem>['CellRendererComponent']
> = ({ children, cellKey, onLayout, style }) => {
  const record = useContext(ChatHistoryLayout);
  return (
    <View
      style={style}
      onLayout={event => {
        onLayout?.(event);
        record?.(cellKey, event);
      }}
    >
      {children}
    </View>
  );
};

export function useChatHistoryAnchor(
  scope: string,
  list: React.RefObject<FlatList<ChatTimelineItem> | null>,
) {
  const state = useRef({
    scope,
    offset: 0,
    viewport: 0,
    cells: new Map<string, Cell>(),
    anchor: undefined as
      | {
          key: string;
          top: number;
          startY: number;
          until: number;
          lastOffset?: number;
        }
      | undefined,
  });
  if (state.current.scope !== scope) {
    state.current = {
      scope,
      offset: 0,
      viewport: 0,
      cells: new Map(),
      anchor: undefined,
    };
  }

  const restore = useCallback(() => {
    const current = state.current;
    const anchor = current.anchor;
    if (!anchor) return;
    if (Date.now() > anchor.until) {
      current.anchor = undefined;
      return;
    }
    const cell = current.cells.get(anchor.key);
    if (!cell || (anchor.lastOffset === undefined && cell.y === anchor.startY))
      return;
    const offset = Math.max(0, cell.y - anchor.top);
    if (offset === anchor.lastOffset) return;
    anchor.lastOffset = offset;
    list.current?.scrollToOffset({ offset, animated: false });
  }, [list]);

  const record = useCallback<CellListener>(
    (key, event) => {
      const { y, height } = event.nativeEvent.layout;
      const current = state.current;
      current.cells.set(key, { y, height });
      if (key === current.anchor?.key) restore();
    },
    [restore],
  );
  const showMeasuredCell = useCallback(
    (key: string) => {
      const cell = state.current.cells.get(key);
      if (!cell || !list.current) return false;
      list.current.scrollToOffset({
        offset: Math.max(0, cell.y - 12),
        animated: false,
      });
      return true;
    },
    [list],
  );
  const isRestoring = useCallback(() => {
    const anchor = state.current.anchor;
    return Boolean(anchor && Date.now() <= anchor.until);
  }, []);

  return {
    record,
    restore,
    showMeasuredCell,
    isRestoring,
    observe(event: NativeSyntheticEvent<NativeScrollEvent>) {
      state.current.offset = event.nativeEvent.contentOffset.y;
      state.current.viewport = event.nativeEvent.layoutMeasurement.height;
    },
    capture(keys: string[]) {
      const current = state.current;
      const visible = keys.flatMap(key => {
        const cell = current.cells.get(key);
        return cell &&
          cell.y >= current.offset &&
          cell.y < current.offset + current.viewport
          ? [{ key, cell }]
          : [];
      });
      // The former first row may lose its date label or sender grouping.
      const candidate = visible[1] ?? visible[0];
      if (!candidate) return;
      current.anchor = {
        key: candidate.key,
        top: candidate.cell.y - current.offset,
        startY: candidate.cell.y,
        until: Date.now() + 1400,
      };
    },
    cancel() {
      state.current.anchor = undefined;
    },
  };
}
