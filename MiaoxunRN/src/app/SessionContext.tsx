/**
 * SessionContext — P3b preparation.
 *
 * Makes the useMiaoxunSession() output available to any component in the tree
 * without prop-drilling through App.tsx. Screens added to the navigation stack
 * in P3b will read session data from this context instead of receiving it as
 * route params.
 */
import React, { createContext, useContext } from 'react';
import { useMiaoxunSession } from '../features/session/useMiaoxunSession';

type SessionContextValue = ReturnType<typeof useMiaoxunSession>;

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({
  session,
  children,
}: {
  session: SessionContextValue;
  children: React.ReactNode;
}) {
  return (
    <SessionContext.Provider value={session}>
      {children}
    </SessionContext.Provider>
  );
}

/**
 * Returns the current session. Must be rendered inside SessionProvider.
 */
export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error('useSession must be used inside SessionProvider');
  }
  return ctx;
}
