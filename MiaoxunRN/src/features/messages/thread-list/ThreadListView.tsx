import React from 'react';
import { FlashList, type FlashListProps } from '@shopify/flash-list';
import type { NativeGesture } from 'react-native-gesture-handler';
import type { Language } from '../../../models/language';
import type { ThemeColors } from '../../../shared/theme';
import type { ThreadRowModel } from './threadRowModel';
import type { DispatchThreadAction } from './useThreadActions';

export type ThreadListViewProps = Pick<
  FlashListProps<ThreadRowModel>,
  | 'style'
  | 'contentContainerStyle'
  | 'renderScrollComponent'
  | 'onScroll'
  | 'renderItem'
  | 'ItemSeparatorComponent'
> & {
  rows: readonly ThreadRowModel[];
  revision: number;
  ListEmptyComponent: React.ReactElement;
  isCurrentAccount: () => boolean;
  authToken?: string;
  active: boolean;
  busy: boolean;
  reduceMotion: boolean;
  language: Language;
  theme: ThemeColors;
  rowGap: number;
  cardRadius: number;
  scrollGesture: NativeGesture;
  onAtTopChange: (atTop: boolean) => void;
  onReveal: (id: string | null) => void;
  onMenu: (id: string, restoreFocus: () => void) => void;
  onAction: DispatchThreadAction;
};

const threadKey = (thread: ThreadRowModel) => thread.stableId;
const threadListContentPosition = { disabled: true };

export function ThreadListView(props: ThreadListViewProps) {
  return (
    <FlashList
      data={props.rows}
      extraData={props.revision}
      renderItem={props.renderItem}
      keyExtractor={threadKey}
      renderScrollComponent={props.renderScrollComponent}
      onScroll={props.onScroll}
      onScrollBeginDrag={() => props.onReveal(null)}
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={false}
      maintainVisibleContentPosition={threadListContentPosition}
      contentContainerStyle={props.contentContainerStyle}
      ItemSeparatorComponent={props.ItemSeparatorComponent}
      style={props.style}
      ListEmptyComponent={props.ListEmptyComponent}
    />
  );
}
