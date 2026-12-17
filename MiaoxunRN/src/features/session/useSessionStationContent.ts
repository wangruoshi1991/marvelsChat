import { useCallback, useRef, useState } from 'react';
import { StationContentDTO } from '../../models/api';
import { emptyStationContent } from './sessionDefaults';
import { useSessionSetter } from './useSessionSetter';
import { useStationActions } from './useStationActions';
import type { SessionScope } from './useSessionScope';
import type { SessionProfile } from './useSessionProfile';

export function useSessionStationContent(
  scope: SessionScope,
  identity: SessionProfile,
) {
  const { token, tokenRef } = scope;
  const { profile } = identity;

  const [stationContent, setStationContent] =
    useState<StationContentDTO>(emptyStationContent);

  // Local station mutations (for example a just-saved post) must win over a
  // bootstrap request that started before the mutation completed. The
  // revision is captured when a bootstrap starts and checked before its
  // station content snapshot is applied.
  const stationContentMutationRevisionRef = useRef(0);

  const setSessionStationContent = useSessionSetter(
    token,
    tokenRef,
    setStationContent,
  );

  const setStationContentFromMutation = useCallback(
    (value: Parameters<typeof setSessionStationContent>[0]) => {
      stationContentMutationRevisionRef.current += 1;
      setSessionStationContent(value);
    },
    [setSessionStationContent],
  );

  const actions = useStationActions({
    token,
    avatarConfig: profile.avatarConfig,
    setStationContent: setStationContentFromMutation,
  });

  return {
    stationContent,
    setStationContent,
    stationContentMutationRevisionRef,
    ...actions,
  };
}
