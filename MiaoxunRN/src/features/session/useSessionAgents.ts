import { useEffect, useRef, useState } from 'react';
import {
  AgentReadinessDTO,
  AgentDTO,
  ModuleDTO,
  OwnedAgentDTO,
} from '../../models/api';
import { useSessionSetter } from './useSessionSetter';
import { agentAccessSnapshot } from '../agents/public';
import type { SessionScope } from './useSessionScope';
import type { SessionCatalog } from './useSessionCatalog';

export function useSessionAgents(scope: SessionScope, catalog: SessionCatalog) {
  const { token, tokenRef, accountDeletionRef } = scope;
  const { products, entitlements, catalogRevision } = catalog;

  const [modules, setModules] = useState<Record<string, ModuleDTO>>({});
  const [agents, setAgents] = useState<AgentDTO[]>([]);
  const [agentReadiness, setAgentReadiness] = useState<
    Record<string, AgentReadinessDTO>
  >({});
  const [ownedAgents, setOwnedAgents] = useState<OwnedAgentDTO[]>([]);

  const agentAccessGenerationRef = useRef(0);
  const agentAccessBlockedRef = useRef(false);
  const agentAccessPendingRef = useRef(new Set<string>());
  const agentAccessAliveRef = useRef(true);
  const agentAccessStateRef = useRef({
    agents,
    ownedAgents,
    products,
    entitlements,
    catalogRevision,
  });
  agentAccessStateRef.current = {
    agents,
    ownedAgents,
    products,
    entitlements,
    catalogRevision,
  };
  const accessStateSnapshot = agentAccessSnapshot(agents, ownedAgents, {
    products,
    entitlements,
    catalogRevision,
  });
  const accessStateRevisionRef = useRef({
    snapshot: accessStateSnapshot,
    value: 0,
  });
  if (accessStateRevisionRef.current.snapshot !== accessStateSnapshot) {
    accessStateRevisionRef.current = {
      snapshot: accessStateSnapshot,
      value: accessStateRevisionRef.current.value + 1,
    };
  }

  useEffect(() => {
    agentAccessAliveRef.current = true;
    return () => {
      agentAccessAliveRef.current = false;
      accountDeletionRef.current = null;
    };
  }, [accountDeletionRef]);

  const setSessionOwnedAgents = useSessionSetter(
    token,
    tokenRef,
    setOwnedAgents,
  );

  return {
    modules,
    setModules,
    agents,
    setAgents,
    agentReadiness,
    setAgentReadiness,
    ownedAgents,
    setOwnedAgents,
    agentAccessGenerationRef,
    agentAccessBlockedRef,
    agentAccessPendingRef,
    agentAccessAliveRef,
    agentAccessStateRef,
    accessStateRevisionRef,
    setSessionOwnedAgents,
  };
}

export type SessionAgents = ReturnType<typeof useSessionAgents>;
