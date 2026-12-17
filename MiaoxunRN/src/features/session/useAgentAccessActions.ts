import { useCallback } from 'react';
import { apiClient } from '../../services/apiClient';
import {
  AlbumAIConsentVersion,
  albumAssistantConsent,
} from '../station/public';
import { createIdempotencyKey } from '../../shared/createIdempotencyKey';
import {
  agentAccessSnapshot,
  resolveAgentRemovalProduct,
  selectAgentProduct,
} from '../agents/public';
import type { SessionScope } from './useSessionScope';
import type { SessionCatalog } from './useSessionCatalog';
import type { SessionAgents } from './useSessionAgents';
import type { SessionBootstrap } from './useSessionBootstrap';

export function useAgentAccessActions(
  scope: SessionScope,
  catalog: SessionCatalog,
  directory: SessionAgents,
  bootstrap: SessionBootstrap,
) {
  const { token, language, tokenRef, accountDeletionRef, sessionVersionRef } =
    scope;
  const { products, entitlements, catalogRevision } = catalog;
  const {
    agents,
    ownedAgents,
    agentAccessGenerationRef,
    agentAccessBlockedRef,
    agentAccessPendingRef,
    agentAccessAliveRef,
    agentAccessStateRef,
    accessStateRevisionRef,
    setSessionOwnedAgents,
  } = directory;
  const { refreshBootstrap } = bootstrap;

  const setAgentEnabled = useCallback(
    async (
      agentId: string,
      enabled: boolean,
      grantedScopes?: string[],
      confirmedAlbumConsent?: AlbumAIConsentVersion,
      confirmedProductVersionId?: string,
    ) => {
      if (!token || tokenRef.current !== token) {
        throw new Error('请先登录。');
      }
      if (agentAccessBlockedRef.current || accountDeletionRef.current)
        throw new Error('账号正在退出或注销，请稍后重试。');
      const agent = agents.find(item => item.key === agentId);
      if (!agent) throw new Error('Agent 已不可用，请刷新后重试。');
      // Capture the scopes shown by this client. Server registry additions must
      // never expand an already confirmed grant while the request is in flight.
      if (enabled && !Array.isArray(grantedScopes))
        throw new Error('请先查看并确认 Agent 的授权范围。');
      const scopes = enabled ? [...grantedScopes!] : [];
      const product = selectAgentProduct(agentId, {
        products,
        entitlements,
        catalogRevision,
      });
      if (
        enabled &&
        (!confirmedProductVersionId ||
          !catalogRevision ||
          product?.status !== 'published' ||
          product.productVersionId !== confirmedProductVersionId)
      )
        throw new Error('请先查看并确认当前产品版本。');
      if (!enabled) {
        const removal = resolveAgentRemovalProduct(agentId, {
          products,
          entitlements,
          catalogRevision,
        });
        if (
          removal.state === 'ambiguous' ||
          removal.state === 'unavailable' ||
          (removal.state === 'selected' &&
            removal.entitlement.productVersionId !==
              confirmedProductVersionId) ||
          (removal.state === 'legacy' && confirmedProductVersionId)
        )
          throw new Error(
            '产品版本已变化或无法确定，请刷新目录后重新确认移除。',
          );
      }
      const confirmedState = agentAccessSnapshot(agents, ownedAgents, {
        products,
        entitlements,
        catalogRevision,
      });
      const confirmedRevision = accessStateRevisionRef.current.value;
      const isAccessCurrent = () =>
        confirmedRevision === accessStateRevisionRef.current.value &&
        confirmedState ===
          agentAccessSnapshot(
            agentAccessStateRef.current.agents,
            agentAccessStateRef.current.ownedAgents,
            {
              products: agentAccessStateRef.current.products,
              entitlements: agentAccessStateRef.current.entitlements,
              catalogRevision: agentAccessStateRef.current.catalogRevision,
            },
          );
      const version = sessionVersionRef.current;
      const generation = agentAccessGenerationRef.current;
      const isCurrent = () =>
        agentAccessAliveRef.current &&
        !agentAccessBlockedRef.current &&
        tokenRef.current === token &&
        sessionVersionRef.current === version &&
        agentAccessGenerationRef.current === generation;
      const assertCurrent = () => {
        if (!isCurrent())
          throw new Error('账号状态已变化，已取消 Agent 授权操作。');
      };
      const key = `${token}:${agentId}`;
      if (agentAccessPendingRef.current.has(key))
        throw new Error('此 Agent 授权正在更新，请稍后查看。');
      agentAccessPendingRef.current.add(key);
      try {
        assertCurrent();
        const consentVersion =
          agentId === 'album-manager' && enabled
            ? await albumAssistantConsent(
                token,
                language,
                () => isCurrent() && isAccessCurrent(),
                confirmedAlbumConsent,
              )
            : undefined;
        assertCurrent();
        if (!isAccessCurrent())
          throw new Error('Agent 信息或授权已更新，请重新查看范围后确认。');
        const updated = await apiClient.setAgentEnabled(
          token,
          agentId,
          enabled,
          consentVersion,
          createIdempotencyKey(),
          scopes,
          confirmedProductVersionId,
        );
        assertCurrent();
        setSessionOwnedAgents(current => {
          const remaining = current.filter(item => item.id !== updated.id);
          return updated.enabled ? [...remaining, updated] : remaining;
        });
        await refreshBootstrap(token, false);
        assertCurrent();
        return updated;
      } finally {
        agentAccessPendingRef.current.delete(key);
      }
    },
    [
      token,
      tokenRef,
      agentAccessBlockedRef,
      accountDeletionRef,
      agents,
      products,
      entitlements,
      catalogRevision,
      ownedAgents,
      accessStateRevisionRef,
      sessionVersionRef,
      agentAccessGenerationRef,
      agentAccessPendingRef,
      agentAccessStateRef,
      agentAccessAliveRef,
      language,
      setSessionOwnedAgents,
      refreshBootstrap,
    ],
  );

  return { setAgentEnabled };
}
