import { useNavigationState } from './useNavigationState';
import { useMessageNavigation } from './useMessageNavigation';
import { useProfileNavigation } from './useProfileNavigation';
import { useWorkspaceActions } from './useWorkspaceActions';
import { useMediaNavigation } from './useMediaNavigation';
import { useRoutePresentation } from './useRoutePresentation';

export function useAppNavigation() {
  const state = useNavigationState();
  const messages = useMessageNavigation(state);
  const profile = useProfileNavigation(state, messages);
  const workspace = useWorkspaceActions(state, messages);
  const media = useMediaNavigation(state, messages);
  const presentation = useRoutePresentation(state, messages);
  return { ...state, messages, profile, workspace, media, presentation };
}
export type AppNavigation = ReturnType<typeof useAppNavigation>;
