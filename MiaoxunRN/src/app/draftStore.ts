import { useState, type SetStateAction } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type {
  AIAssistObjectReference,
  AIAssistScene,
} from '../features/assist/aiAssistTypes';
import type { AssistMessageSource } from '../features/assist/assistMessageSource';
import type { ChatDraftSnapshot } from '../features/messages/MessagesScreen';
import type { AIContextReference } from '../models/aiTask';
import type { WorkspaceDiscussionContext } from '../models/workspaceContext';

type DraftState = {
  accessDrafts: { owner: string; threads: Record<string, ChatDraftSnapshot> };
  requestDraftState: { owner: string; text: string };
  requestContext: {
    owner: string;
    scene: AIAssistScene;
    object?: AIAssistObjectReference;
    references?: AIContextReference[];
  } | null;
  butlerDraft: string;
  butlerDraftOwner: string;
  butlerSource?: AssistMessageSource;
  butlerWorkspaceContext?: WorkspaceDiscussionContext;
  butlerReferences: AIContextReference[];
};

const emptyDrafts = (): DraftState => ({
  accessDrafts: { owner: '', threads: {} },
  requestDraftState: { owner: '', text: '' },
  requestContext: null,
  butlerDraft: '',
  butlerDraftOwner: '',
  butlerSource: undefined,
  butlerWorkspaceContext: undefined,
  butlerReferences: [],
});

function createDraftStore() {
  const store = createStore<DraftState>(emptyDrafts);
  const setField =
    <K extends keyof DraftState>(key: K) =>
    (value: SetStateAction<DraftState[K]>) =>
      store.setState(previous => ({
        ...previous,
        [key]: typeof value === 'function' ? value(previous[key]) : value,
      }));
  return {
    store,
    actions: {
      setAccessDrafts: setField('accessDrafts'),
      setRequestDraftState: setField('requestDraftState'),
      setRequestContext: setField('requestContext'),
      setButlerDraft: setField('butlerDraft'),
      setButlerDraftOwner: setField('butlerDraftOwner'),
      setButlerSource: setField('butlerSource'),
      setButlerWorkspaceContext: setField('butlerWorkspaceContext'),
      setButlerReferences: setField('butlerReferences'),
      clearDrafts: () => store.setState(emptyDrafts()),
    },
  };
}

export function useDraftStore() {
  const [{ store, actions }] = useState(createDraftStore);
  return [useStore(store), actions] as const;
}
