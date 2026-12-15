import React from 'react';
import { ThreadListScreen } from './ThreadListScreen';

export { ChatScreen } from './chat/ChatScreen';
export type {
  ChatDraftSnapshot,
  ComposerPreparationResult,
  ComposerToolTarget,
  MessageTab,
  UserAvatarRenderer,
} from './chat/ChatScreen';

export function MessagesScreen(
  props: React.ComponentProps<typeof ThreadListScreen>,
) {
  return <ThreadListScreen {...props} />;
}
