import { useState, type SetStateAction } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { SecondFloorTool } from '../features/second-floor/SecondFloorScreen';
import type { VoiceCallPosition } from '../features/voiceCalls/VoiceCallBar';
import type { SecondFloorPullPreview } from '../shared/gestures/secondFloorGesture';

function createCallOverlayStore() {
  const store = createStore(() => ({
    callMinimized: false,
    callPosition: undefined as VoiceCallPosition | undefined,
    appCallLayerBlocking: false,
  }));
  return {
    store,
    actions: {
      setCallMinimized: (callMinimized: boolean) =>
        store.setState({ callMinimized }),
      setCallPosition: (callPosition: VoiceCallPosition | undefined) =>
        store.setState({ callPosition }),
      setAppCallLayerBlocking: (appCallLayerBlocking: boolean) =>
        store.setState({ appCallLayerBlocking }),
    },
  };
}

function createSecondFloorStore() {
  const store = createStore(() => ({
    secondFloorOpen: false,
    secondFloorBusy: false,
    secondFloorPreview: null as SecondFloorPullPreview | null,
    secondFloorViewport: { width: 0, height: 0 },
    secondFloorTool: null as SecondFloorTool | null,
  }));
  return {
    store,
    actions: {
      setSecondFloorOpen: (
        secondFloorOpen: boolean,
        secondFloorTool: SecondFloorTool | null = null,
      ) =>
        store.setState({
          secondFloorOpen,
          secondFloorBusy: false,
          secondFloorPreview: null,
          secondFloorTool,
        }),
      setSecondFloorPreview: (
        secondFloorPreview: SecondFloorPullPreview | null,
      ) => store.setState({ secondFloorPreview }),
      setSecondFloorBusy: (secondFloorBusy: boolean) =>
        store.setState({ secondFloorBusy }),
      setSecondFloorTool: (secondFloorTool: SecondFloorTool | null) =>
        store.setState({ secondFloorTool }),
      setSecondFloorViewport: (
        update: SetStateAction<{ width: number; height: number }>,
      ) =>
        store.setState(({ secondFloorViewport }) => ({
          secondFloorViewport:
            typeof update === 'function' ? update(secondFloorViewport) : update,
        })),
    },
  };
}

export function useCallOverlayStore() {
  const [{ store, actions }] = useState(createCallOverlayStore);
  return [useStore(store), actions] as const;
}

export function useSecondFloorStore() {
  const [{ store, actions }] = useState(createSecondFloorStore);
  return [useStore(store), actions] as const;
}
