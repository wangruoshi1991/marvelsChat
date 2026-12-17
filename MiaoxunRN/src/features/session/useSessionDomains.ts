import { useSessionScope } from './useSessionScope';
import { useSessionThreads } from './useSessionThreads';
import { useSessionCatalog } from './useSessionCatalog';
import { useSessionAgents } from './useSessionAgents';
import { useSessionProfile } from './useSessionProfile';
import { useSessionStationContent } from './useSessionStationContent';
import { useSessionNotifications } from './useSessionNotifications';

export function useSessionDomains() {
  const scope = useSessionScope();
  const chat = useSessionThreads(scope);
  const catalog = useSessionCatalog();
  const directory = useSessionAgents(scope, catalog);
  const identity = useSessionProfile(scope);
  const station = useSessionStationContent(scope, identity);
  const notifications = useSessionNotifications(scope);
  return { scope, chat, catalog, directory, identity, station, notifications };
}

export type SessionDomains = ReturnType<typeof useSessionDomains>;
