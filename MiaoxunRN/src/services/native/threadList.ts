import { NativeEventEmitter, NativeModules } from 'react-native';
import type { SemanticColors } from '../../shared/theme/tokens';

export type NativeThreadListRow = Readonly<{
  stableId: string;
  title: string;
  accessibilityTitle: string;
  preview: string;
  unread: number;
  manualUnread: boolean;
  pinned: boolean;
  muted: boolean;
  mention: boolean;
  announcement: boolean;
  avatarKey: string;
  avatarUrl?: string;
  avatarText: string;
  avatarColor?: string;
  avatarForeground?: string;
  timestamp: string;
  allowedActions: readonly string[];
}>;

export type NativeThreadListSnapshot = Readonly<{
  version: number;
  authToken?: string;
  rows: readonly NativeThreadListRow[];
  active: boolean;
  busy: boolean;
  reduceMotion: boolean;
  language: string;
  theme: SemanticColors & Readonly<{ scheme: string }>;
  rowGap: number;
  cardRadius: number;
}>;

export type NativeThreadListEvent = Readonly<{
  scope: string;
  version: number;
  action: string;
  id: string;
  requestId: number;
}>;

function bridge() {
  const module = NativeModules.MiaoxunThreadListBridge;
  if (!module) throw new Error('MiaoxunThreadListBridge is not registered');
  return module;
}

export const threadListNative = {
  get enabled(): boolean {
    return bridge().enabled === true;
  },
  update(scope: string, snapshot: NativeThreadListSnapshot) {
    bridge().update(scope, JSON.stringify(snapshot));
  },
  reset(scope: string) {
    bridge().reset(scope);
  },
  focus(scope: string, id: string) {
    bridge().focus(scope, id);
  },
  subscribe(callback: (event: NativeThreadListEvent) => void) {
    const emitter = new NativeEventEmitter(bridge());
    const subscription = emitter.addListener(
      'MiaoxunThreadListAction',
      callback,
    );
    return () => subscription.remove();
  },
};
