import React from 'react';
import { View } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import {
  agentWorkspace,
  workspaceAwaitingPlan,
} from '../__fixtures__/agentWorkspace';
import { AIAssistProvider } from '../src/features/assist/AIAssistProvider';
import { AgentWorkspaceCard } from '../src/features/workspaces/AgentWorkspaceCard';
import { agentWorkspaceApi } from '../src/services/api/agentWorkspaceApi';
import { OverlayProvider } from '../src/shared/overlay/OverlayHost';
import { palettes } from '../src/shared/theme';
import { WorkspaceButton } from '../src/shared/workspaceUi';

jest.mock('../src/services/api/agentWorkspaceApi', () => ({
  agentWorkspaceApi: { decide: jest.fn() },
}));

const decide = jest.mocked(agentWorkspaceApi.decide);
let tree: Renderer.ReactTestRenderer | undefined;

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  decide.mockReset();
  jest.useRealTimers();
});

async function showCard(workspace = workspaceAwaitingPlan()) {
  const onOpen = jest.fn();
  const onPlanApproved = jest.fn();
  await act(async () => {
    tree = Renderer.create(
      <AIAssistProvider routeKey="test" onAskButler={jest.fn()}>
        <OverlayProvider>
          <AgentWorkspaceCard
            workspace={workspace}
            token="account"
            active
            agents={[]}
            palette={palettes.light}
            language="zh"
            grid={false}
            onOpen={onOpen}
            onPlanApproved={onPlanApproved}
          />
        </OverlayProvider>
      </AIAssistProvider>,
    );
  });
  return { onOpen, onPlanApproved };
}

const plan = () =>
  tree!.root
    .findAllByType(View)
    .find(node => node.props.testID === 'workspace-plan-summary');
const button = () =>
  tree!.root
    .findAllByType(WorkspaceButton)
    .find(node => node.props.testID === 'workspace-approve-plan');

test('the waiting card approves its visible revision once without opening the detail screen', async () => {
  const waiting = workspaceAwaitingPlan();
  const approved = agentWorkspace({
    status: 'queued',
    revision: waiting.revision + 1,
  });
  let resolve!: (value: typeof approved) => void;
  decide.mockReturnValueOnce(
    new Promise(done => {
      resolve = done;
    }),
  );
  const { onOpen, onPlanApproved } = await showCard(waiting);
  expect(plan()).toBeDefined();
  expect(button()?.props.label).toBe('开始执行');
  const press = button()?.props.onPress;
  await act(async () => {
    press();
    press();
  });
  expect(button()?.props.busy).toBe(true);
  expect(decide).toHaveBeenCalledTimes(1);
  expect(decide).toHaveBeenCalledWith('account', waiting, 'approve_plan');
  expect(onOpen).not.toHaveBeenCalled();
  await act(async () => {
    resolve(approved);
  });
  expect(onPlanApproved).toHaveBeenCalledWith(approved);
  expect(button()).toBeUndefined();
});

test('single-step cards do not display plan summaries or approval actions', async () => {
  const waiting = workspaceAwaitingPlan();
  await showCard(agentWorkspace({ steps: waiting.steps.slice(0, 2) }));
  expect(plan()).toBeUndefined();
  expect(button()).toBeUndefined();
});

test('a visible plan without the server action stays read-only', async () => {
  await showCard({ ...workspaceAwaitingPlan(), allowedActions: ['cancel'] });
  expect(plan()).toBeDefined();
  expect(button()).toBeUndefined();
});
