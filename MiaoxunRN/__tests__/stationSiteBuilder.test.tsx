import React from 'react';
import { TextInput } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import * as Keychain from 'react-native-keychain';
import { SiteBuilder } from '../src/features/station/SiteBuilder';
import { emptyProfile } from '../src/features/session/sessionDefaults';
import { setAIContractSession } from '../src/services/aiContract';
import { aiTaskApi } from '../src/services/api/aiTaskApi';
import * as siteSubmission from '../src/services/siteSubmission';
import { palettes } from '../src/shared/theme';
import { AITaskCard } from '../src/features/ai/AIInteraction';

jest.mock('../src/features/ai/useAITasks', () =>
  jest.requireActual('../src/features/ai/useAITasks'),
);
jest.mock('../src/services/api/aiTaskApi', () => ({
  aiTaskApi: { list: jest.fn() },
}));

const owner = 'builder-fixture';
const service = 'com.gary.miaoxun.rn.site-task.' + owner;
const session = 'builder-test-session';
const onCreateDraft = jest.fn();
const onRefreshTaskArtifacts = jest.fn();
let renderer: Renderer.ReactTestRenderer;
let stored: { username: string; password: string } | undefined;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  setAIContractSession(session, { aiTasks: 1, siteDocuments: 2 });
  jest.mocked(aiTaskApi.list).mockResolvedValue([]);
  onCreateDraft.mockRejectedValue(new Error('Response lost'));
  stored = undefined;
  jest.mocked(Keychain.getGenericPassword).mockImplementation(async options =>
    options?.service === service && stored
      ? {
          ...stored,
          service,
          storage: 'KeystoreAESGCM_NoAuth' as Keychain.STORAGE_TYPE,
        }
      : false,
  );
  jest
    .mocked(Keychain.setGenericPassword)
    .mockImplementation(async (username, password, options) => {
      expect(options?.service).toBe(service);
      stored = { username, password };
      return {
        service,
        storage: 'KeystoreAESGCM_NoAuth' as Keychain.STORAGE_TYPE,
      };
    });
  jest
    .mocked(Keychain.resetGenericPassword)
    .mockImplementation(async options => {
      expect(options?.service).toBe(service);
      stored = undefined;
      return true;
    });
});
afterEach(() => {
  act(() => renderer?.unmount());
  jest.restoreAllMocks();
  jest.useRealTimers();
});

async function mount(configured = true) {
  await act(async () => {
    renderer = Renderer.create(
      <SiteBuilder
        active
        token={session}
        language="zh"
        palette={palettes.light}
        profile={{ ...emptyProfile, userId: owner }}
        siteDrafts={[]}
        readiness={{
          configured,
          requiredEnv: [],
          missingEnv: [],
          optionalEnv: [],
          missingOptionalEnv: [],
          capabilityNeeds: [],
          providers: {},
        }}
        onCreateDraft={onCreateDraft}
        onRefreshTaskArtifacts={onRefreshTaskArtifacts}
        onActionMessage={jest.fn()}
        onOpenTask={jest.fn()}
      />,
    );
  });
}
const button = () => renderer.root.findByProps({ accessibilityLabel: '生成' });
const edit = (prompt: string) =>
  act(() => renderer.root.findByType(TextInput).props.onChangeText(prompt));
const submit = () =>
  act(async () => {
    await button().props.onPress();
  });

test('the real task hook requests the site draft list on entry', async () => {
  await mount();
  expect(aiTaskApi.list).toHaveBeenCalledWith(
    session,
    expect.objectContaining({ kind: 'site_draft' }),
    expect.any(AbortSignal),
  );
});

test('an unconfigured builder cannot send even a nonempty prompt', async () => {
  await mount(false);
  edit('主页');
  expect(button().props.disabled).toBe(true);
  await submit();
  expect(onCreateDraft).not.toHaveBeenCalled();
  expect(Keychain.setGenericPassword).not.toHaveBeenCalled();
});

test('persists before sending and retains the submission when the response is lost', async () => {
  const save = jest.spyOn(siteSubmission, 'prepareSiteSubmission');
  await mount();
  edit('主页');
  await submit();
  expect(onCreateDraft).toHaveBeenCalledTimes(1);
  const request = onCreateDraft.mock.calls[0][0];
  expect(save.mock.invocationCallOrder[0]).toBeLessThan(
    onCreateDraft.mock.invocationCallOrder[0],
  );
  expect(
    jest.mocked(Keychain.setGenericPassword).mock.invocationCallOrder[0],
  ).toBeLessThan(onCreateDraft.mock.invocationCallOrder[0]);
  expect(Keychain.setGenericPassword).toHaveBeenCalledWith(
    owner,
    JSON.stringify(request),
    { service },
  );
  expect(Keychain.resetGenericPassword).not.toHaveBeenCalled();
  expect(await siteSubmission.readSiteSubmission(owner)).toEqual(request);
});

test('replays the released key for a trimmed match and rotates it on edit', async () => {
  const old = { prompt: '主页', idempotencyKey: 'existing-key' };
  stored = { username: owner, password: JSON.stringify(old) };
  await mount();
  expect(onCreateDraft).not.toHaveBeenCalled();
  edit('  主页  ');
  await submit();
  expect(onCreateDraft).toHaveBeenLastCalledWith(old);
  edit('新主页');
  await submit();
  const next = onCreateDraft.mock.calls[1][0];
  expect(next.prompt).toBe('新主页');
  expect(next.idempotencyKey).not.toBe(old.idempotencyKey);
  expect(await siteSubmission.readSiteSubmission(owner)).toEqual(next);
});

test('clears only the acknowledged request', async () => {
  const saved = { prompt: '新主页', idempotencyKey: 'latest-key' };
  stored = { username: owner, password: JSON.stringify(saved) };
  await siteSubmission.acknowledgeSiteSubmission(owner, 'previous-key');
  expect(await siteSubmission.readSiteSubmission(owner)).toEqual(saved);
  expect(Keychain.resetGenericPassword).not.toHaveBeenCalled();
  await siteSubmission.acknowledgeSiteSubmission(owner, saved.idempotencyKey);
  expect(Keychain.resetGenericPassword).toHaveBeenCalledWith({ service });
  expect(await siteSubmission.readSiteSubmission(owner)).toBeNull();
});

test('keeps an accepted task visible after cleanup fails and replays its key on re-entry', async () => {
  const receipt = {
    id: 'replayed-task',
    kind: 'site_draft',
    status: 'succeeded',
    phase: 'succeeded',
    revision: 2,
    goal: '主页',
    contextRefs: [],
    artifacts: [],
    allowedActions: [],
    approval: null,
  };
  jest
    .mocked(Keychain.resetGenericPassword)
    .mockRejectedValueOnce(new Error('Keychain unavailable'));
  onCreateDraft.mockResolvedValueOnce({ task: receipt });
  await mount();
  edit('主页');
  await submit();
  const request = onCreateDraft.mock.calls[0][0];
  expect(renderer.root.findByType(AITaskCard).props.task).toEqual(receipt);
  expect(onRefreshTaskArtifacts).toHaveBeenCalledTimes(1);
  expect(renderer.root.findByType(TextInput).props.value).toBe('');
  expect(
    renderer.root.findAllByProps({ accessibilityRole: 'alert' }),
  ).toHaveLength(0);
  expect(await siteSubmission.readSiteSubmission(owner)).toEqual(request);

  act(() => renderer.unmount());
  onRefreshTaskArtifacts.mockClear();
  onCreateDraft.mockResolvedValueOnce({ task: receipt });
  await mount();
  expect(renderer.root.findByType(TextInput).props.value).toBe(request.prompt);
  expect(onCreateDraft).toHaveBeenCalledTimes(1);
  await submit();
  expect(onCreateDraft).toHaveBeenLastCalledWith(request);
  expect(renderer.root.findByType(AITaskCard).props.task).toEqual(receipt);
  expect(onRefreshTaskArtifacts).toHaveBeenCalledTimes(1);
  expect(await siteSubmission.readSiteSubmission(owner)).toBeNull();
});
