import { focusManager, onlineManager } from '@tanstack/react-query';
import { AppState } from 'react-native';

import { subscribeRealtimeQueryTransport } from './realtimeQueryTransport';

export function startMobileQueryLifecycle() {
  focusManager.setFocused(
    AppState.currentState !== 'inactive' &&
      AppState.currentState !== 'background',
  );
  const appStateSubscription = AppState.addEventListener('change', state =>
    focusManager.setFocused(state === 'active'),
  );
  const unsubscribeTransport = subscribeRealtimeQueryTransport(online =>
    onlineManager.setOnline(online),
  );

  return () => {
    appStateSubscription.remove();
    unsubscribeTransport();
    focusManager.setFocused(undefined);
    onlineManager.setOnline(true);
  };
}
