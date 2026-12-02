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

type RouteElementsContextValue = {
  /** The fully-wired tab shell (previous RootScreen JSX). */
  shell: React.ReactNode;
  /** The fully-wired ChatScreen element, or null when no thread is open. */
  chat: React.ReactNode;
  settings: React.ReactNode;
  deleteAccount: React.ReactNode;
  stationLocation: React.ReactNode;
  stationProfileEdit: React.ReactNode;
  qrCode: React.ReactNode;
  createGroup: React.ReactNode;
  palette: Palette;
};

const RouteElementsContext = createContext<RouteElementsContextValue | null>(
  null,
);

export function RouteElementsProvider({
  shell,
  chat,
  settings,
  deleteAccount,
  stationLocation,
  stationProfileEdit,
  qrCode,
  createGroup,
  palette,
  children,
}: RouteElementsContextValue & { children: React.ReactNode }) {
  return (
    <RouteElementsContext.Provider
      value={{
        shell,
        chat,
        settings,
        deleteAccount,
        stationLocation,
        stationProfileEdit,
        qrCode,
        createGroup,
        palette,
      }}
    >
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
