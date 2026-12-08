/**
 * RouteElementsContext — P3b.
 *
 * App (the stateful component) builds the tab-shell element and the chat
 * element and provides both here, above the NavigationContainer, so the
 * Tabs/Chat/Butler screens — which the navigator mounts — can render them
 * without prop-drilling. All state stays in App.
 */
import React, { createContext, useContext } from 'react';
import type { Palette } from '../shared/theme';
import type { Language } from '../features/session/sessionTypes';
import type { StationContentScreenProps } from '../features/station/StationContentScreen';
import type { StationOutfitScreenProps } from '../features/station/StationOutfitScreen';
import type { StationPostComposerScreenProps } from '../features/station/StationPostComposerScreen';
import type { GroupAnnouncementScreenProps } from '../features/messages/ChatGroupAnnouncementSheet';
import type { createThreadSettingsSource } from './threadSettingsSource';
import type { ChatAttachmentPreviewRequest } from '../features/messages/chatAttachmentPreviewContext';
import type { ChatAttachmentReviewSource } from '../features/messages/ChatAttachmentReviewRegistration';
import type { ChatPhotoAlbumSource } from '../features/messages/ChatPhotoAlbumRegistration';
import type { ChatForwardSource } from '../features/messages/ChatForwardRegistration';
import type { StationPhotoPreviewRequest } from '../features/station/StationPhotoPreview';

export type GroupAnnouncementEntry = {
  ownerId: string;
  threadId: string;
  groupId: string;
};

type RouteElementsContextValue = {
  /** The fully-wired tab shell (previous RootScreen JSX). */
  shell: React.ReactNode;
  /** The fully-wired ChatScreen element, or null when no thread is open. */
  chat: React.ReactNode;
  mergedForward: {
    ownerId?: string;
    token: string;
    threadId?: string;
    language: Language;
    reduceMotion: boolean;
    callOwnsBack: boolean;
    allowRemoval: () => boolean;
  };
  groupAnnouncement: {
    token: string;
    screenFor: (
      entry: GroupAnnouncementEntry,
      source: string | undefined,
      scope: string,
    ) => Omit<GroupAnnouncementScreenProps, 'token'> | null;
  };
  threadSettings: {
    source: ReturnType<typeof createThreadSettingsSource>;
    ownerId?: string;
    reduceMotion: boolean;
    callOwnsBack: boolean;
    allowRemoval: () => boolean;
  };
  chatAttachmentPreview: {
    request: (ChatAttachmentPreviewRequest & { sourceKey: string }) | undefined;
    open: (
      request: ChatAttachmentPreviewRequest,
      sourceKey: string,
    ) => void | (() => void);
    callOwnsBack: boolean;
    allowRemoval: () => boolean;
  };
  stationPhotoPreview: {
    request: (StationPhotoPreviewRequest & { sourceKey: string }) | undefined;
    open: (
      request: StationPhotoPreviewRequest,
      sourceKey: string,
    ) => (() => void) | undefined;
    callOwnsBack: boolean;
    allowRemoval: () => boolean;
  };
  chatForward: {
    request:
      | (ChatForwardSource & { sourceKey: string; threadId: string })
      | undefined;
    open: (source: ChatForwardSource, sourceKey: string) => void | (() => void);
    reduceMotion: boolean;
    callOwnsBack: boolean;
    allowRemoval: () => boolean;
  };
  chatAttachmentReview: {
    request:
      | (ChatAttachmentReviewSource & { sourceKey: string; threadId: string })
      | undefined;
    open: (
      source: ChatAttachmentReviewSource,
      sourceKey: string,
    ) => void | (() => void);
    reduceMotion: boolean;
    callOwnsBack: boolean;
    allowRemoval: () => boolean;
  };
  chatPhotoAlbum: {
    request:
      | (ChatPhotoAlbumSource & { sourceKey: string; threadId: string })
      | undefined;
    open: (
      source: ChatPhotoAlbumSource,
      sourceKey: string,
    ) => void | (() => void);
    reduceMotion: boolean;
    callOwnsBack: boolean;
    allowRemoval: () => boolean;
  };
  settings: React.ReactNode;
  deleteAccount: React.ReactNode;
  stationLocation: React.ReactNode;
  stationProfileEdit: React.ReactNode;
  stationAvatar3d: React.ReactNode;
  stationContent: Omit<StationContentScreenProps, 'entry'>;
  stationOutfit: StationOutfitScreenProps & { ownerId?: string };
  stationPostComposer: Omit<StationPostComposerScreenProps, 'initialDraft'>;
  qrCode: React.ReactNode;
  createGroup: React.ReactNode;
  search: React.ReactNode;
  groupJoin: React.ReactNode;
  messageActions: React.ReactNode;
  publicProfile: React.ReactNode;
  task: React.ReactNode;
  callOverlay: React.ReactNode;
  palette: Palette;
};

const RouteElementsContext = createContext<RouteElementsContextValue | null>(
  null,
);

export function RouteElementsProvider({
  children,
  ...elements
}: RouteElementsContextValue & { children: React.ReactNode }) {
  return (
    <RouteElementsContext.Provider value={elements}>
      {children}
    </RouteElementsContext.Provider>
  );
}

export function useRouteElements(): RouteElementsContextValue {
  const ctx = useContext(RouteElementsContext);
  if (!ctx) {
    throw new Error(
      'useRouteElements must be used inside RouteElementsProvider',
    );
  }
  return ctx;
}
