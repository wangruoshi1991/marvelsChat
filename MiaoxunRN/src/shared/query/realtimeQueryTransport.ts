import { useSyncExternalStore } from 'react';

type Listener = (online: boolean) => void;

const listeners = new Set<Listener>();
let online = true;
let currentOwner: object | undefined;
let taskEvents = false;
const taskEventListeners = new Set<() => void>();

function subscribeTaskEvents(listener: () => void) {
  taskEventListeners.add(listener);
  return () => taskEventListeners.delete(listener);
}

function publishTaskEvents(available: boolean) {
  if (taskEvents === available) return;
  taskEvents = available;
  for (const listener of taskEventListeners) listener();
}

export function useTaskRealtimeAvailable() {
  return useSyncExternalStore(subscribeTaskEvents, () => taskEvents);
}

function publish(nextOnline: boolean) {
  if (online === nextOnline) return;
  online = nextOnline;
  for (const listener of listeners) listener(online);
}

export function subscribeRealtimeQueryTransport(listener: Listener) {
  listeners.add(listener);
  listener(online);
  return () => {
    listeners.delete(listener);
  };
}

export function trackRealtimeQueryTransport() {
  const owner = {};
  currentOwner = owner;
  publishTaskEvents(false);
  publish(false);
  return {
    setOnline(connected: boolean) {
      if (currentOwner !== owner) return;
      if (!connected) publishTaskEvents(false);
      publish(connected);
    },
    setTaskEvents(events: unknown) {
      if (currentOwner !== owner) return;
      publishTaskEvents(
        online &&
          Array.isArray(events) &&
          events.includes('tasks.changed') &&
          events.includes('workspaces.changed'),
      );
    },
    dispose() {
      if (currentOwner !== owner) return;
      currentOwner = undefined;
      publishTaskEvents(false);
      publish(true);
    },
  };
}
