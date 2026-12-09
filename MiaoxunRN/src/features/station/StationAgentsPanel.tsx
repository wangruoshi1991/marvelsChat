import React, { useCallback, useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  AgentDTO,
  OwnedAgentDTO,
  ProductCatalogProductDTO,
  ProductEntitlementDTO,
} from '../../models/api';
import { textFor } from '../../shared/i18n';
import { styles } from '../../shared/styles';
import { ThemeColors } from '../../shared/theme';
import { Language } from '../session/useMiaoxunSession';
import {
  AgentList,
  AgentMark,
  moduleBindingForAgent,
} from './StationAgentCards';
import { resolveStationColors } from './stationTheme';
import { useAgentAccessConfirmation } from '../agents/useAgentAccessConfirmation';
import {
  agentAccessMatchesDeclaration,
  AgentProductAccessState,
  resolveAgentProductAccess,
} from '../agents/agentAccess';
import type { AlbumAIConsentVersion } from './albumAssistantAuthorization';

export function StationAgentsPanel({
  token,
  active,
  palette,
  language,
  agents,
  ownedAgents,
  products,
  entitlements,
  catalogRevision,
  onOpenAgentThread,
  onSetAgentEnabled,
  onActionMessage,
  onActionError,
}: {
  token: string;
  active: boolean;
  palette: ThemeColors;
  language: Language;
  agents: AgentDTO[];
  ownedAgents: OwnedAgentDTO[];
  products: ProductCatalogProductDTO[];
  entitlements: ProductEntitlementDTO[];
  catalogRevision: string | null;
  onOpenAgentThread: (agentId: string) => void;
  onSetAgentEnabled: (
    agentId: string,
    enabled: boolean,
    grantedScopes?: string[],
    albumAIConsentVersion?: AlbumAIConsentVersion,
    productVersionId?: string,
  ) => Promise<OwnedAgentDTO>;
  onActionMessage: (message: string) => void;
  onActionError: (error: unknown) => void;
}) {
  const { confirmAccess, updatingAgents, errors } = useAgentAccessConfirmation({
    accessToken: token,
    active,
    language,
    agents,
    ownedAgents,
    products,
    entitlements,
    catalogRevision,
    onSetAgentEnabled,
    onChanged: action =>
      onActionMessage(
        textFor(
          language,
          action === 'remove'
            ? 'Agent 已移除'
            : action === 'reauthorize'
            ? 'Agent 授权已更新'
            : 'Agent 已添加',
          action === 'remove'
            ? 'Agent removed'
            : action === 'reauthorize'
            ? 'Agent access updated'
            : 'Agent added',
        ),
      ),
    onError: onActionError,
  });
  const updatingAgentId = [...updatingAgents][0] || null;
  const colors = resolveStationColors(palette);
  const registeredByKey = useMemo(
    () => new Map(agents.map(agent => [agent.key, agent])),
    [agents],
  );
  const ownedCards = ownedAgents
    .filter(agent => agent.id !== 'media-retrieval')
    .filter(agent => agent.enabled)
    .map(agent => ({
      ...agent,
      identity: agent.identity,
    }));
  // A disabled Agent returns to 「推荐添加」, so the filter keys off the
  // *enabled* cards rather than every owned row.
  const recommendedAgents = useMemo(() => {
    const enabledIds = new Set(ownedCards.map(agent => agent.id));
    return agents.filter(
      agent =>
        agent.key !== 'media-retrieval' &&
        agent.published === true &&
        !enabledIds.has(agent.key),
    );
  }, [agents, ownedCards]);
  const productAccess = useCallback(
    (agent: AgentDTO): AgentProductAccessState =>
      resolveAgentProductAccess(agent, {
        products,
        entitlements,
        catalogRevision,
      }),
    [catalogRevision, entitlements, products],
  );
  const reconsentAgentIds = useMemo(
    () =>
      new Set(
        ownedCards
          .filter(owned => {
            const agent = registeredByKey.get(owned.id);
            if (!agent) return false;
            const access = productAccess(agent);
            return (
              access === 'reconsent_required' ||
              (access === 'available' &&
                !agentAccessMatchesDeclaration(agent, owned))
            );
          })
          .map(agent => agent.id),
      ),
    [ownedCards, productAccess, registeredByKey],
  );
  const productStatusLabel = (state: AgentProductAccessState) => {
    switch (state) {
      case 'product_paused':
        return textFor(language, '产品已暂停', 'Product paused');
      case 'product_unavailable':
        return textFor(language, '产品暂不可用', 'Product unavailable');
      case 'entitlement_unavailable':
        return textFor(language, '授权暂不可用', 'Entitlement unavailable');
      case 'reconsent_required':
        return textFor(language, '需要重新同意授权', 'Re-consent required');
      case 'product_not_published':
        return textFor(
          language,
          '产品未发布，暂不可添加',
          'Product is not published',
        );
      case 'catalog_unavailable':
        return textFor(language, '目录状态不可用', 'Catalog unavailable');
      default:
        return textFor(language, '添加', 'Add');
    }
  };
  return (
    <View style={styles.stationPanelStack}>
      <AgentList
        palette={palette}
        language={language}
        agents={ownedCards}
        updatingAgentId={updatingAgentId}
        onOpenAgentThread={onOpenAgentThread}
        onRemoveAgent={agentId => confirmAccess(agentId, 'remove')}
        onReauthorizeAgent={agentId => confirmAccess(agentId, 'reauthorize')}
        errors={errors}
        reconsentAgentIds={reconsentAgentIds}
        readdAgentIds={
          new Set(
            ownedCards
              .filter(owned => {
                const agent = registeredByKey.get(owned.id);
                return agent && !agentAccessMatchesDeclaration(agent, owned);
              })
              .map(agent => agent.id),
          )
        }
      />

      {/*
       * The prototype's `#me-agents-panel` shows only the owned grid, so the
       * 「能力工作区」 block is gone. This 「推荐添加」 row stays: it is the app's
       * only way to add an Agent, and the access-confirmation contract is
       * pinned to it by 18 tests.
       */}
      <View style={styles.stationRecommendAgents}>
        {recommendedAgents.length ? (
          <View style={styles.stationOwnedAgentGrid}>
            {recommendedAgents.map(agent => {
              const accessState = productAccess(agent);
              const isReconsent = accessState === 'reconsent_required';
              const isAvailable = accessState === 'available' || isReconsent;
              return (
                <Pressable
                  key={agent.key}
                  accessibilityRole="button"
                  accessibilityLabel={textFor(
                    language,
                    isReconsent
                      ? `重新同意${agent.name}授权`
                      : `添加${agent.name}`,
                    isReconsent
                      ? `Re-consent to ${agent.name}`
                      : `Add ${agent.name}`,
                  )}
                  disabled={updatingAgentId === agent.key || !isAvailable}
                  onPress={() => {
                    if (isAvailable)
                      confirmAccess(
                        agent.key,
                        isReconsent ? 'reauthorize' : 'add',
                      );
                  }}
                  style={[
                    styles.stationOwnedAgentCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                    (updatingAgentId === agent.key || !isAvailable) &&
                      styles.stationAgentCardDisabled,
                  ]}
                >
                  <AgentMark palette={palette} agent={agent} />
                  <View style={styles.stationOwnedAgentCopy}>
                    <Text
                      style={[
                        styles.stationOwnedAgentName,
                        { color: colors.text },
                      ]}
                    >
                      {agent.name}
                    </Text>
                    <Text
                      style={[
                        styles.stationOwnedAgentDesc,
                        { color: colors.secondaryText },
                      ]}
                    >
                      {moduleBindingForAgent(agent.key, language)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.stationOwnedAgentStatus,
                      { backgroundColor: colors.accent, color: colors.surface },
                    ]}
                  >
                    {updatingAgentId === agent.key
                      ? isReconsent
                        ? textFor(language, '授权中', 'Authorizing')
                        : textFor(language, '添加中', 'Adding')
                      : productStatusLabel(accessState)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Text
            style={[styles.relationshipEmpty, { color: colors.secondaryText }]}
          >
            {textFor(language, '暂无可添加 Agent。', 'No more agents to add.')}
          </Text>
        )}
      </View>
    </View>
  );
}
