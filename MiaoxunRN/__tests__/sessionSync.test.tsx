import React from 'react';
import { AppState, Text, TextInput } from 'react-native';
import type { AppStateStatus } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import type {
  AgentDTO,
  AppSyncDTO,
  BootstrapDTO,
  ChatHistoryPageDTO,
  ChatSyncPageDTO,
  ConversationStateDTO,
  MessageDTO,
  OwnedAgentDTO,
  ProfileDTO,
  ProductCatalogProductDTO,
  ProductEntitlementDTO,
  ThreadDTO,
} from '../src/models/api';
import { contentPreviewReference } from '../src/models/chatContentPreview';
import { avatar3dAttemptStore } from '../src/services/avatar3dAttemptStore';
import { appApi } from '../src/services/api/appApi';
import { authApi } from '../src/services/api/authApi';
import { MiaoxunApiError } from '../src/services/api/http';
import { apiClient } from '../src/services/apiClient';
import { tokenStore } from '../src/services/tokenStore';
import { useMiaoxunSession } from '../src/features/session/useMiaoxunSession';
import { AuthScreen } from '../src/features/auth/AuthScreen';
import { DeleteAccountSheet } from '../src/features/settings/DeleteAccountSheet';
import { albumAssistantConsent } from '../src/features/station/albumAssistantAuthorization';
import { defaultUIPreferences } from '../src/features/ui/uiPreferences';
import { mobileQueryClient } from '../src/shared/query/mobileQueryClient';
import { palettes } from '../src/shared/theme';
import {
  assertAIContract,
  clearAIContractSession,
  supportsAlbumChangeAdmission,
  supportsAlbumChanges,
} from '../src/services/aiContract';

jest.mock('../src/services/apiClient', () => ({
  apiClient: {
    bootstrap: jest.fn(),
    sync: jest.fn(),
    chatSyncPage: jest.fn(),
    sendMessage: jest.fn(),
    batchDeleteMessages: jest.fn(),
    deleteMessage: jest.fn(),
    messages: jest.fn(),
    messageHistory: jest.fn(),
    recallMessage: jest.fn(),
    notifications: jest.fn(),
    markThreadRead: jest.fn(),
    threadState: jest.fn(),
    updateThreadPreferences: jest.fn(),
    hideConversation: jest.fn(),
    clearConversationHistory: jest.fn(),
    logout: jest.fn(),
    login: jest.fn(),
    register: jest.fn(),
    relationships: jest.fn(),
    deleteAccount: jest.fn(),
    accountSession: jest.fn(),
    stationContent: jest.fn(),
    createStationPost: jest.fn(),
    updateProfile: jest.fn(),
    updateStationConfig: jest.fn(),
    setAgentEnabled: jest.fn(),
    confirmUIPreferences: jest.fn(),
    resetUIPreferences: jest.fn(),
    undoUIPreferences: jest.fn(),
  },
  buildRealtimeUrl: (path: string) => `ws://127.0.0.1:4390${path}`,
  setAuthSessionExpiredHandler: () => () => undefined,
  isAuthSessionError: (error: unknown) =>
    Boolean(
      error &&
        typeof error === 'object' &&
        'status' in error &&
        error.status === 401,
    ),
}));

jest.mock('../src/features/station/albumAssistantAuthorization', () => ({
  albumAssistantConsent: jest.fn(),
}));

jest.mock('../src/services/avatar3dAttemptStore', () => ({
  avatar3dAttemptStore: {
    clear: jest.fn(),
  },
}));

jest.mock('../src/services/tokenStore', () => ({
  tokenStore: {
    read: jest.fn(),
    save: jest.fn(),
    clear: jest.fn(),
  },
}));

const mockedApiClient = apiClient as jest.Mocked<typeof apiClient>;
const mockedAvatar3dAttemptStore = avatar3dAttemptStore as jest.Mocked<
  typeof avatar3dAttemptStore
>;
const mockedTokenStore = tokenStore as jest.Mocked<typeof tokenStore>;
const mockedAlbumConsent = jest.mocked(albumAssistantConsent);
let currentSession: ReturnType<typeof useMiaoxunSession> | null = null;
let currentWorkspaceAccess:
  | ReturnType<typeof useMiaoxunSession>['setAgentEnabled']
  | null = null;

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  static readonly OPEN = 1;

  readyState = 0;

  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  close = jest.fn();
  send = jest.fn();

  constructor(readonly url: string) {
    MockWebSocket.instances.push(this);
  }

  emitReady() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
    this.onmessage?.({ data: JSON.stringify({ type: 'connection.ready' }) });
  }

  disconnect() {
    this.readyState = 3;
    this.onclose?.();
  }

  emit(payload: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

const bootstrap: BootstrapDTO = {
  serverTime: '2026-07-10T06:00:00.000Z',
  user: {
    id: 'user-1',
    email: 'tester@example.com',
    displayName: 'Tester',
    aiId: '900000000000001',
    role: 'user',
  },
  profile: {
    headline: '',
    publicLocation: '',
    experienceYears: null,
    languages: [],
    userId: 'user-1',
    nickname: 'Tester',
    avatarText: 'T',
    avatarConfig: {},
    bio: '',
    community: '',
    activityArea: '',
    miaoPoints: 0,
    followingCount: 0,
    followersCount: 0,
    likesCount: 0,
    collectionsCount: 0,
    stationConfig: {},
  },
  threads: [],
  messagesByThread: {},
  notices: [],
  unreadNoticeCount: 0,
  profileVisibility: {
    showBio: true,
    showAiId: true,
    showCounts: true,
    showCommunity: true,
    showActivityArea: true,
    showCollections: true,
    showPosts: true,
    showAlbum: true,
    showDiary: true,
    showMusic: true,
    showFiles: false,
    showFollowingList: false,
    showFollowersList: false,
  },
  searchHistory: [],
  relationships: { following: [], followers: [], friends: [] },
  stationContent: {
    posts: [],
    diaryEntries: [],
    albums: [],
    mediaAssets: [],
    outfits: [],
    siteDrafts: [],
    fileAssets: [],
    comicDiaries: [],
    videoDrafts: [],
  },
  agents: { registered: [], owned: [] },
  products: [],
  entitlements: [],
  catalogRevision: 'catalog-empty',
  catalogStatus: 'ready',
  agentReadiness: {},
  modules: {},
};

const deletionThreadId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const deletionMessages: MessageDTO[] = [1, 2, 3].map(index => ({
  id: `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb${index}`,
  threadId: deletionThreadId,
  senderName: 'Tester',
  senderType: 'user',
  content: `Message ${index}`,
  createdAt: `2026-07-10T05:00:0${index}.000Z`,
}));
const deletionThread = {
  id: deletionThreadId,
  title: 'Chat',
  avatarText: 'C',
  kind: 'direct',
  pinned: false,
  lastContent: deletionMessages[2].content,
  lastMessageAt: deletionMessages[2].createdAt,
  unreadCount: 0,
};
const deletionBootstrap: BootstrapDTO = {
  ...bootstrap,
  chatBatchDeleteEnabled: true,
  threads: [deletionThread],
  messagesByThread: { [deletionThread.id]: deletionMessages },
};

function AuthorizationWorkspace({
  setAgentEnabled,
}: {
  setAgentEnabled: ReturnType<typeof useMiaoxunSession>['setAgentEnabled'];
}) {
  currentWorkspaceAccess = setAgentEnabled;
  return null;
}

function SessionHarness({ workspaceKey }: { workspaceKey?: string } = {}) {
  currentSession = useMiaoxunSession();
  return workspaceKey ? (
    <AuthorizationWorkspace
      key={workspaceKey}
      setAgentEnabled={currentSession.setAgentEnabled}
    />
  ) : null;
}

function AccountDeletionHarness() {
  const session = useMiaoxunSession();
  currentSession = session;
  return session.token ? (
    <DeleteAccountSheet
      palette={palettes.light}
      language="zh"
      isBusy={
        session.accountDeletionStatus === 'checking' ||
        session.accountDeletionStatus === 'submitting'
      }
      status={session.accountDeletionStatus}
      onBack={() => undefined}
      onRecheck={session.recheckAccountDeletion}
      onDeleteAccount={async password => {
        await session.deleteAccount(password);
      }}
    />
  ) : (
    <AuthScreen
      palette={palettes.light}
      language="zh"
      isBusy={session.isBusy}
      errorMessage={session.errorMessage}
      accountDeletionReviewNeeded={
        session.accountDeletionStatus === 'session-expired'
      }
      onSignIn={session.signIn}
      onSignUp={session.signUp}
    />
  );
}

// Authorization fixtures are isolated from the existing empty-registry tests.
function authorizationBootstrap(): BootstrapDTO {
  const registered: AgentDTO[] = [
    {
      key: 'album-manager',
      name: '相册管理',
      version: '0.2.3',
      category: 'media-management',
      identity: {
        avatarKind: 'agent-mark' as const,
        mark: '测',
        shape: 'circle' as const,
        colors: {
          background: '#123456',
          foreground: '#ffffff',
          accent: '#abcdef',
        },
      },
      description: '相册管理',
      capabilities: [],
      permissions: ['album:read'],
      status: 'registered',
    },
    {
      key: 'site-builder',
      name: '建站',
      version: '0.1.0',
      category: 'station-builder',
      identity: {
        avatarKind: 'agent-mark' as const,
        mark: '测',
        shape: 'circle' as const,
        colors: {
          background: '#123456',
          foreground: '#ffffff',
          accent: '#abcdef',
        },
      },
      description: '建站',
      capabilities: [],
      permissions: ['station:read'],
      status: 'registered',
    },
  ];
  return {
    ...bootstrap,
    agents: { registered, owned: [] },
    catalogRevision: 'authorization-catalog-1',
    products: registered.map(agent => ({
      id: `product-${agent.key}`,
      productKey: agent.key,
      version: '1.0.0',
      displayName: agent.name,
      description: agent.description,
      supportedPlatforms: ['ios', 'android'],
      status: 'published',
      productVersionId: `product-version-${agent.key}`,
      contractHash: `contract-${agent.key}`,
      dependencies: [
        {
          agentKey: agent.key,
          agentReleaseId: `release-${agent.key}`,
          version: agent.version,
          scopes: agent.permissions,
          contractHash: `contract-${agent.key}`,
          identity: agent.identity,
        },
      ],
    })),
  };
}

function accessGrant(
  agent: AgentDTO,
  grantedScopes = agent.permissions,
): OwnedAgentDTO {
  return {
    id: agent.key,
    name: agent.name,
    description: agent.description,
    category: agent.category,
    identity: {
      avatarKind: 'agent-mark' as const,
      mark: '测',
      shape: 'circle' as const,
      colors: {
        background: '#123456',
        foreground: '#ffffff',
        accent: '#abcdef',
      },
    },
    enabled: true,
    grantedScopes: [...grantedScopes],
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(finish => {
    resolve = finish;
  });
  return { promise, resolve };
}

async function flushEffects() {
  for (let index = 0; index < 4; index += 1) {
    await new Promise<void>(resolve => setImmediate(resolve));
  }
}

describe('session synchronization', () => {
  const emptySync: AppSyncDTO = {
    threads: [],
    messagesByThread: {},
    notices: [],
    unreadNoticeCount: 0,
    products: [],
    entitlements: [],
    catalogRevision: 'catalog-empty',
    catalogStatus: 'ready',
    serverTime: '2026-07-10T06:00:01.000Z',
  };

  const emptyChatSyncPage: ChatSyncPageDTO = {
    threads: [],
    messagesByThread: {},
    updatedMessagesByThread: {},
    deletedMessageIdsByThread: {},
    nextCursor: 'chat-start',
    hasMore: false,
  };
  const pagedThread = {
    ...deletionThread,
    peerUserId: 'chat-peer',
    historyRevision: 0,
  };
  const pagedBootstrap: BootstrapDTO = {
    ...deletionBootstrap,
    threads: [pagedThread],
    chatSyncCursor: 'chat-start',
    chatHistoryPaginationEnabled: true,
  };

  const groupThread: ThreadDTO = {
    id: 'group-thread',
    groupId: 'group-id',
    kind: 'group',
    title: 'Original group name',
    status: '3 人群聊',
    groupManagementRevision: 1,
    groupMembershipStatus: 'active',
    avatarText: '群',
    pinned: false,
    lastContent: '',
    unreadCount: 0,
  };

  beforeEach(() => {
    clearAIContractSession();
    jest.restoreAllMocks();
    jest.clearAllMocks();
    currentSession = null;
    currentWorkspaceAccess = null;
    MockWebSocket.instances = [];
    Object.defineProperty(globalThis, 'WebSocket', {
      configurable: true,
      writable: true,
      value: MockWebSocket,
    });
    mockedTokenStore.read.mockResolvedValue('saved-token');
    mockedTokenStore.clear.mockResolvedValue(undefined);
    mockedTokenStore.save.mockResolvedValue(undefined);
    mockedAvatar3dAttemptStore.clear.mockResolvedValue(undefined);
    mockedApiClient.bootstrap.mockResolvedValue(bootstrap);
    mockedApiClient.updateProfile.mockResolvedValue(bootstrap.profile);
    mockedApiClient.updateStationConfig.mockResolvedValue(bootstrap.profile);
    mockedApiClient.setAgentEnabled.mockReset();
    mockedAlbumConsent.mockReset().mockResolvedValue(undefined);
    mockedApiClient.logout.mockResolvedValue({ ok: true });
    mockedApiClient.login.mockResolvedValue({
      user: bootstrap.user,
      session: { token: 'new-token', expiresAt: '2026-10-01T00:00:00.000Z' },
    });
    mockedApiClient.register.mockResolvedValue({
      user: bootstrap.user,
      session: {
        token: 'registered-token',
        expiresAt: '2026-10-01T00:00:00.000Z',
      },
    });
    mockedApiClient.relationships.mockResolvedValue([]);
    mockedApiClient.deleteAccount.mockResolvedValue({
      deleted: true,
      cleanupStatus: 'pending',
    });
    mockedApiClient.sync.mockResolvedValue(emptySync);
    mockedApiClient.chatSyncPage
      .mockReset()
      .mockResolvedValue(emptyChatSyncPage);
  });

  test('album change discovery survives incremental reconnect and a full refresh applies the paused state', async () => {
    const enabled: BootstrapDTO = {
      ...bootstrap,
      contracts: { ...bootstrap.contracts, albumChanges: 1 },
      albumChangesEnabled: true,
    };
    mockedApiClient.bootstrap.mockResolvedValueOnce(enabled);
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    try {
      expect(supportsAlbumChangeAdmission('saved-token')).toBe(true);
      await ReactTestRenderer.act(async () => {
        await currentSession!.incrementalSync();
      });
      expect(supportsAlbumChangeAdmission('saved-token')).toBe(true);
      mockedApiClient.bootstrap.mockResolvedValueOnce({
        ...enabled,
        albumChangesEnabled: false,
      });
      await ReactTestRenderer.act(async () => {
        await currentSession!.refreshBootstrap();
      });
      expect(supportsAlbumChangeAdmission('saved-token')).toBe(false);
      expect(supportsAlbumChanges('saved-token')).toBe(true);
      expect(supportsAlbumChanges('other-token')).toBe(false);
    } finally {
      await ReactTestRenderer.act(async () => renderer.unmount());
    }
  });

  test('resumes from the last applied chat page and preserves deletion, recall and clear revisions', async () => {
    mockedApiClient.bootstrap.mockResolvedValueOnce(pagedBootstrap);
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    const [first, second, third] = deletionMessages;
    const recalled = {
      ...third,
      content: '',
      recalledAt: emptySync.serverTime,
    };
    const added = {
      ...third,
      id: 'live-extra',
      content: 'Added during outage',
    };
    mockedApiClient.chatSyncPage
      .mockResolvedValueOnce({
        ...emptyChatSyncPage,
        threads: [pagedThread],
        messagesByThread: { [pagedThread.id]: [added] },
        updatedMessagesByThread: { [pagedThread.id]: [recalled] },
        deletedMessageIdsByThread: { [pagedThread.id]: [second.id] },
        nextCursor: 'chat-page-1',
        hasMore: true,
      })
      .mockRejectedValueOnce(new Error('network interrupted'));
    await ReactTestRenderer.act(async () => {
      await currentSession!.incrementalSync();
    });
    expect(currentSession!.chatSyncFailed).toBe(true);
    expect(currentSession!.threads[0].messages).toEqual([
      expect.objectContaining({ id: first.id }),
      expect.objectContaining({
        id: third.id,
        content: '',
        recalledAt: recalled.recalledAt,
      }),
      expect.objectContaining({ id: added.id }),
    ]);
    const newHistory = { ...added, id: 'after-clear', historyRevision: 1 };
    mockedApiClient.chatSyncPage
      .mockResolvedValueOnce({
        ...emptyChatSyncPage,
        threads: [pagedThread],
        messagesByThread: { [pagedThread.id]: [second, third, added] },
        nextCursor: 'chat-page-2',
        hasMore: true,
      })
      .mockResolvedValueOnce({
        ...emptyChatSyncPage,
        threads: [{ ...pagedThread, historyRevision: 1 }],
        messagesByThread: { [pagedThread.id]: [newHistory] },
        nextCursor: 'chat-end',
      });
    // A normal foreground bootstrap may finish while catching up. Its new
    // snapshot cursor must not replace the live page checkpoint.
    mockedApiClient.bootstrap.mockResolvedValueOnce({
      ...pagedBootstrap,
      messagesByThread: { [pagedThread.id]: [first] },
      chatSyncCursor: 'unrelated-bootstrap-cursor',
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.refreshBootstrap();
      await currentSession!.incrementalSync();
    });
    expect(mockedApiClient.sync.mock.calls).toEqual([
      [pagedBootstrap.serverTime, 'saved-token', { chatSync: true }],
      [emptySync.serverTime, 'saved-token', { chatSync: true }],
    ]);
    expect(mockedApiClient.chatSyncPage.mock.calls).toEqual([
      ['chat-start', 'saved-token'],
      ['chat-page-1', 'saved-token'],
      ['chat-page-1', 'saved-token'],
      ['chat-page-2', 'saved-token'],
    ]);
    expect(currentSession!.chatSyncFailed).toBe(false);
    expect(currentSession!.threads[0]).toMatchObject({
      historyRevision: 1,
      messages: [{ id: newHistory.id }],
    });
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('authoritatively reloads the ordinary window once after a server cursor reset', async () => {
    mockedApiClient.bootstrap.mockResolvedValueOnce({
      ...pagedBootstrap,
      threads: [{ ...pagedThread, historyRevision: 2 }],
      messagesByThread: {
        [pagedThread.id]: [{ ...deletionMessages[0], historyRevision: 2 }],
      },
    });
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    mockedApiClient.bootstrap.mockResolvedValueOnce({
      ...pagedBootstrap,
      chatSyncCursor: 'restored-start',
      messagesByThread: { [pagedThread.id]: [deletionMessages[2]] },
    });
    mockedApiClient.chatSyncPage
      .mockRejectedValueOnce(
        new MiaoxunApiError('reset', {
          status: 409,
          code: 'CHAT_SYNC_CURSOR_RESET',
        }),
      )
      .mockResolvedValueOnce({
        ...emptyChatSyncPage,
        nextCursor: 'restored-end',
      });
    await ReactTestRenderer.act(async () => {
      await currentSession!.incrementalSync();
    });
    expect(mockedApiClient.bootstrap).toHaveBeenCalledTimes(2);
    expect(mockedApiClient.chatSyncPage.mock.calls).toEqual([
      ['chat-start', 'saved-token'],
      ['restored-start', 'saved-token'],
    ]);
    expect(currentSession!.threads[0]).toMatchObject({
      historyRevision: 0,
      messages: [{ id: deletionMessages[2].id }],
    });
    expect(currentSession!.chatHistoryRecoveryGeneration).toBe(1);
    expect(currentSession!.chatSyncFailed).toBe(false);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test.each(['retry', 'accepted'] as const)(
    'reconciles pending attachment sends after a cursor reset (%s)',
    async outcome => {
      mockedApiClient.bootstrap.mockResolvedValueOnce(pagedBootstrap);
      let renderer!: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<SessionHarness />);
        await flushEffects();
      });

      const acknowledgement = deferred<void>();
      mockedApiClient.sendMessage.mockReturnValueOnce(
        acknowledgement.promise.then(() => {
          throw new Error('Response interrupted');
        }),
      );
      const attachmentIds = ['d1000000-0000-4000-8000-000000000001'];
      let pending!: Promise<boolean>;
      await ReactTestRenderer.act(async () => {
        pending = currentSession!.sendMessage(
          pagedThread.id,
          'Pending attachment',
          undefined,
          undefined,
          [],
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          attachmentIds,
        );
      });
      const local = currentSession!.threads[0].messages.find(
        message => message.localStatus === 'sending',
      );
      expect(local?.clientMessageId).toBeTruthy();
      const restoredMessage = {
        ...deletionMessages[2],
        content: 'Pending attachment',
        clientMessageId: local!.clientMessageId,
      };
      mockedApiClient.bootstrap.mockResolvedValueOnce({
        ...pagedBootstrap,
        chatSyncCursor: 'restored-start',
        messagesByThread: {
          [pagedThread.id]: outcome === 'accepted' ? [restoredMessage] : [],
        },
      });
      mockedApiClient.chatSyncPage.mockRejectedValueOnce(
        new MiaoxunApiError('reset', {
          status: 409,
          code: 'CHAT_SYNC_CURSOR_RESET',
        }),
      );
      await ReactTestRenderer.act(async () => {
        await currentSession!.incrementalSync();
        acknowledgement.resolve(undefined);
        await expect(pending).resolves.toBe(false);
      });

      if (outcome === 'retry') {
        expect(currentSession!.threads[0].messages).toMatchObject([
          {
            id: local!.id,
            clientMessageId: local!.clientMessageId,
            localStatus: 'failed',
            localFailure: { message: 'Response interrupted' },
            metadata: { attachmentIds },
          },
        ]);
        mockedApiClient.sendMessage.mockResolvedValueOnce({
          messages: [restoredMessage],
        });
        await ReactTestRenderer.act(async () => {
          await expect(
            currentSession!.sendMessage(pagedThread.id, '', local!.id),
          ).resolves.toBe(true);
        });
        expect(mockedApiClient.sendMessage.mock.calls.at(-1)?.[5]).toBe(
          local!.clientMessageId,
        );
        expect(mockedApiClient.sendMessage.mock.calls.at(-1)?.[12]).toEqual(
          attachmentIds,
        );
      }
      expect(currentSession!.threads[0].messages).toMatchObject([
        { id: restoredMessage.id, clientMessageId: local!.clientMessageId },
      ]);
      await ReactTestRenderer.act(async () => renderer.unmount());
    },
  );

  test.each(['latest', 'around'])(
    'rejects a %s history response from before a reset at the same history revision',
    async mode => {
      mockedApiClient.bootstrap.mockResolvedValueOnce(pagedBootstrap);
      let renderer!: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<SessionHarness />);
        await flushEffects();
      });

      const stale = deletionMessages[2];
      const restored = deletionMessages[0];
      const page = deferred<ChatHistoryPageDTO>();
      mockedApiClient.messageHistory.mockReturnValueOnce(page.promise);
      const pending = currentSession!.loadConversationHistory(
        pagedThread.id,
        mode === 'around' ? { around: stale.id } : {},
      );
      mockedApiClient.bootstrap.mockResolvedValueOnce({
        ...pagedBootstrap,
        chatSyncCursor: 'restored-start',
        messagesByThread: { [pagedThread.id]: [restored] },
      });
      mockedApiClient.chatSyncPage.mockRejectedValueOnce(
        new MiaoxunApiError('reset', {
          status: 409,
          code: 'CHAT_SYNC_CURSOR_RESET',
        }),
      );
      await ReactTestRenderer.act(async () => {
        await currentSession!.incrementalSync();
      });
      expect(currentSession!.threads[0].historyRecoveryGeneration).toBe(1);
      expect(currentSession!.threads[0].historyRevision).toBe(0);

      await ReactTestRenderer.act(async () => {
        page.resolve({
          items: [stale],
          historyRevision: 0,
          nextCursor: null,
        });
        await expect(pending).rejects.toMatchObject({
          code: 'CHAT_HISTORY_CHANGED',
        });
      });
      expect(currentSession!.threads[0].messages).toMatchObject([
        { id: restored.id },
      ]);
      expect(currentSession!.threads[0].historyPage).toBeUndefined();
      await ReactTestRenderer.act(async () => renderer.unmount());
    },
  );

  test('does not apply an in-flight chat page after replacing the authenticated session', async () => {
    mockedApiClient.bootstrap.mockResolvedValueOnce(pagedBootstrap);
    const page = deferred<ChatSyncPageDTO>();
    mockedApiClient.chatSyncPage.mockReturnValueOnce(page.promise);
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    let pending!: Promise<void>;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    await ReactTestRenderer.act(async () => {
      pending = currentSession!.incrementalSync();
      await flushEffects();
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.signOut();
      await currentSession!.signIn('new-account', 'test-only-password');
      page.resolve({
        ...emptyChatSyncPage,
        threads: [pagedThread],
        messagesByThread: { [pagedThread.id]: [deletionMessages[0]] },
        nextCursor: 'old-account-only',
        hasMore: true,
      });
      await pending;
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.incrementalSync();
    });
    expect(currentSession!.token).toBe('new-token');
    expect(currentSession!.threads).toEqual([]);
    expect(mockedApiClient.chatSyncPage.mock.calls).toEqual([
      ['chat-start', 'saved-token'],
    ]);
    expect(mockedApiClient.sync).toHaveBeenLastCalledWith(
      bootstrap.serverTime,
      'new-token',
    );
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('pauses a fenced retry in the background and resumes the same cursor on foreground', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    const previousAppState = AppState.currentState;
    AppState.currentState = 'active';
    const listeners = new Set<(state: AppStateStatus) => void>();
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, listener) => {
        listeners.add(listener);
        return {
          remove: () => {
            listeners.delete(listener);
          },
        };
      });
    const changeState = (next: AppStateStatus) => {
      AppState.currentState = next;
      listeners.forEach(listener => listener(next));
    };
    mockedApiClient.bootstrap.mockResolvedValueOnce(pagedBootstrap);
    mockedApiClient.chatSyncPage
      .mockResolvedValueOnce({
        ...emptyChatSyncPage,
        nextCursor: 'fenced',
        retryAfterMs: 1500,
      })
      .mockResolvedValueOnce({ ...emptyChatSyncPage, nextCursor: 'unfenced' });
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    try {
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<SessionHarness />);
        await flushEffects();
      });
      await ReactTestRenderer.act(async () => {
        await currentSession!.incrementalSync();
        changeState('background');
        jest.advanceTimersByTime(1500);
      });
      expect(mockedApiClient.chatSyncPage).toHaveBeenCalledTimes(1);
      await ReactTestRenderer.act(async () => {
        changeState('active');
        await flushEffects();
      });
      expect(mockedApiClient.chatSyncPage).toHaveBeenLastCalledWith(
        'fenced',
        'saved-token',
      );
      expect(currentSession!.chatSyncFailed).toBe(false);
    } finally {
      await ReactTestRenderer.act(async () => renderer?.unmount());
      AppState.currentState = previousAppState;
      jest.useRealTimers();
    }
  });

  test('chat message text availability follows the server and resets on sign-out', async () => {
    mockedApiClient.bootstrap.mockResolvedValueOnce({
      ...bootstrap,
      chatMessageText: { translate: true, transcribe: false },
    });
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    expect(currentSession!.chatMessageText).toEqual({
      translate: true,
      transcribe: false,
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.incrementalSync();
    });
    expect(currentSession!.chatMessageText).toBeUndefined();

    mockedApiClient.sync.mockResolvedValueOnce({
      ...emptySync,
      chatMessageText: { translate: false, transcribe: true },
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.incrementalSync();
    });
    expect(currentSession!.chatMessageText).toEqual({
      translate: false,
      transcribe: true,
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.signOut();
    });
    expect(currentSession!.chatMessageText).toBeUndefined();
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test.each([
    'chatHistoryFiltersEnabled',
    'chatImageHistoryEnabled',
    'chatOriginalImageEnabled',
    'chatGroupUnreadMentionNavigationEnabled',
  ] as const)(
    '%s follows the active server capability and resets on sign-out',
    async capability => {
      mockedApiClient.bootstrap.mockResolvedValueOnce({
        ...bootstrap,
        [capability]: true,
      });
      let renderer!: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<SessionHarness />);
        await flushEffects();
      });
      expect(currentSession![capability]).toBe(true);

      await ReactTestRenderer.act(async () => {
        await currentSession!.incrementalSync();
      });
      expect(currentSession![capability]).toBe(false);

      mockedApiClient.sync.mockResolvedValueOnce({
        ...emptySync,
        [capability]: true,
      });
      await ReactTestRenderer.act(async () => {
        await currentSession!.incrementalSync();
      });
      expect(currentSession![capability]).toBe(true);

      await ReactTestRenderer.act(async () => {
        await currentSession!.signOut();
      });
      expect(currentSession![capability]).toBe(false);
      await ReactTestRenderer.act(async () => renderer.unmount());
    },
  );

  test('group pin refresh follows thread invalidation, reconnect and authenticated capability changes', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    const enabledSync = { ...emptySync, chatGroupMessagePinEnabled: true };
    mockedApiClient.bootstrap.mockResolvedValueOnce({
      ...bootstrap,
      chatGroupMessagePinEnabled: true,
      threads: [groupThread],
    });
    mockedApiClient.sync.mockResolvedValue(enabledSync);
    let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

    try {
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<SessionHarness />);
        await flushEffects();
      });
      expect(currentSession!.chatGroupMessagePinEnabled).toBe(true);
      const bootstrapVersion = currentSession!.groupMessagePinSyncVersion;
      expect(bootstrapVersion).toBeGreaterThan(0);

      const socket = MockWebSocket.instances.at(-1)!;
      mockedApiClient.sync.mockRejectedValueOnce(new Error('sync unavailable'));
      await ReactTestRenderer.act(async () => {
        socket.emit({ type: 'threads.changed' });
        await flushEffects();
      });
      expect(currentSession!.groupMessagePinSyncVersion).toBe(bootstrapVersion);

      currentSession!.setActiveThreadId(groupThread.id);
      mockedApiClient.sync.mockRejectedValueOnce(new Error('sync unavailable'));
      await ReactTestRenderer.act(async () => {
        socket.emit({ type: 'threads.changed' });
        await flushEffects();
      });
      const eventVersion = currentSession!.groupMessagePinSyncVersion;
      expect(eventVersion).toBeGreaterThan(bootstrapVersion);

      await ReactTestRenderer.act(async () => {
        socket.disconnect();
        jest.advanceTimersByTime(1000);
        MockWebSocket.instances.at(-1)!.emitReady();
        await flushEffects();
      });
      const reconnectVersion = currentSession!.groupMessagePinSyncVersion;
      expect(reconnectVersion).toBeGreaterThan(eventVersion);

      mockedApiClient.sync.mockResolvedValueOnce(emptySync);
      await ReactTestRenderer.act(async () => {
        await currentSession!.incrementalSync();
      });
      expect(currentSession!.chatGroupMessagePinEnabled).toBe(false);
      expect(currentSession!.groupMessagePinSyncVersion).toBe(reconnectVersion);

      await ReactTestRenderer.act(async () => {
        await currentSession!.incrementalSync();
      });
      expect(currentSession!.chatGroupMessagePinEnabled).toBe(true);
      const enabledVersion = currentSession!.groupMessagePinSyncVersion;

      const pending = deferred<AppSyncDTO>();
      mockedApiClient.sync.mockReturnValueOnce(pending.promise);
      const syncing = currentSession!.incrementalSync();
      await ReactTestRenderer.act(async () => {
        await currentSession!.signOut();
        pending.resolve(enabledSync);
        await syncing;
      });
      expect(currentSession!.chatGroupMessagePinEnabled).toBe(false);
      expect(currentSession!.groupMessagePinSyncVersion).toBe(enabledVersion);
    } finally {
      await ReactTestRenderer.act(async () => renderer?.unmount());
      jest.useRealTimers();
    }
  });

  test('confirmed announcements survive a stale sync and a new version restores the reminder', async () => {
    const announced = {
      ...groupThread,
      groupAnnouncementVersion: 1,
      groupAnnouncementUnread: true,
    };
    mockedApiClient.bootstrap.mockResolvedValueOnce({
      ...bootstrap,
      chatGroupAnnouncementReadEnabled: true,
      threads: [announced],
    });
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    expect(currentSession!.chatGroupAnnouncementReadEnabled).toBe(true);
    expect(currentSession!.threads[0].groupAnnouncementUnread).toBe(true);

    const previousVersion = currentSession!.groupAnnouncementSyncVersion;
    mockedApiClient.sync.mockRejectedValueOnce(new Error('sync unavailable'));
    await ReactTestRenderer.act(async () => {
      MockWebSocket.instances.at(-1)!.emit({ type: 'threads.changed' });
      await flushEffects();
    });
    expect(currentSession!.groupAnnouncementSyncVersion).toBeGreaterThan(
      previousVersion,
    );

    await ReactTestRenderer.act(async () => {
      currentSession!.applyGroupAnnouncementState(
        groupThread.groupId!,
        1,
        false,
      );
    });
    mockedApiClient.sync.mockResolvedValueOnce({
      ...emptySync,
      chatGroupAnnouncementReadEnabled: true,
      threads: [announced],
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.incrementalSync();
    });
    expect(currentSession!.threads[0].groupAnnouncementUnread).toBe(false);

    mockedApiClient.sync.mockResolvedValueOnce({
      ...emptySync,
      chatGroupAnnouncementReadEnabled: true,
      threads: [
        {
          ...announced,
          groupManagementRevision: 2,
          groupAnnouncementVersion: 2,
        },
      ],
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.incrementalSync();
      currentSession!.applyGroupAnnouncementState(
        groupThread.groupId!,
        1,
        false,
      );
    });
    expect(currentSession!.threads[0].groupAnnouncementVersion).toBe(2);
    expect(currentSession!.threads[0].groupAnnouncementUnread).toBe(true);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('group receipts and membership survive older snapshots and accept a newer rejoin', async () => {
    const originalGroup = {
      ...bootstrap,
      chatGroupManagementEnabled: true,
      threads: [groupThread],
    };
    const pendingSync = deferred<AppSyncDTO>();
    const pendingBootstrap = deferred<BootstrapDTO>();
    mockedApiClient.bootstrap.mockResolvedValue(originalGroup);
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    expect(currentSession!.chatGroupManagementEnabled).toBe(true);

    mockedApiClient.sync.mockReturnValueOnce(pendingSync.promise);
    mockedApiClient.bootstrap.mockReturnValueOnce(pendingBootstrap.promise);
    const syncing = currentSession!.incrementalSync();
    const bootstrapping = currentSession!.refreshBootstrap();
    let rename!: Promise<void>;
    await ReactTestRenderer.act(async () => {
      rename = currentSession!.refreshGroupChat(groupThread.groupId!, {
        id: groupThread.groupId!,
        title: 'Renamed by the group owner',
        announcement: '',
        revision: 2,
        role: 'owner',
        members: [],
        maxMembers: 50,
      });
    });
    expect(currentSession!.threads[0].title).toBe('Renamed by the group owner');

    await ReactTestRenderer.act(async () => {
      pendingSync.resolve({
        ...emptySync,
        chatGroupManagementEnabled: true,
        threads: [groupThread],
      });
      pendingBootstrap.resolve(originalGroup);
      await Promise.all([syncing, bootstrapping, rename]);
    });
    expect(currentSession!.threads[0]).toMatchObject({
      title: 'Renamed by the group owner',
      groupManagementRevision: 2,
      groupMembershipStatus: 'active',
    });
    expect(mockedApiClient.bootstrap).toHaveBeenCalledTimes(3);

    const leaveReceipt = { ok: true as const, groupManagementRevision: 3 };
    await ReactTestRenderer.act(async () => {
      await currentSession!.refreshGroupChat(
        groupThread.groupId!,
        leaveReceipt,
      );
    });
    expect(currentSession!.threads[0]).toMatchObject({
      title: 'Renamed by the group owner',
      groupManagementRevision: 3,
      groupMembershipStatus: 'left',
    });

    mockedApiClient.sync.mockResolvedValueOnce({
      ...emptySync,
      chatGroupManagementEnabled: true,
      threads: [
        {
          ...groupThread,
          title: 'Group after rejoining',
          groupManagementRevision: 5,
        },
      ],
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.incrementalSync();
      await currentSession!.refreshGroupChat(
        groupThread.groupId!,
        leaveReceipt,
      );
    });
    expect(currentSession!.threads[0]).toMatchObject({
      title: 'Group after rejoining',
      groupManagementRevision: 5,
      groupMembershipStatus: 'active',
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.signOut();
    });
    expect(currentSession!.chatGroupManagementEnabled).toBe(false);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('an approved join uses a fresh authenticated snapshot and requires active group membership', async () => {
    const enabled = { ...bootstrap, chatGroupJoinApprovalEnabled: true };
    mockedApiClient.bootstrap.mockResolvedValue(enabled);
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    try {
      expect(currentSession!.chatGroupJoinApprovalEnabled).toBe(true);
      const beforeApproval = deferred<BootstrapDTO>();
      mockedApiClient.bootstrap
        .mockReturnValueOnce(beforeApproval.promise)
        .mockResolvedValueOnce({ ...enabled, threads: [groupThread] });
      const refreshing = currentSession!.refreshBootstrap();
      const opening = currentSession!.loadApprovedGroupThread(groupThread.id);

      await ReactTestRenderer.act(async () => {
        beforeApproval.resolve(enabled);
        await refreshing;
        await expect(opening).resolves.toMatchObject(groupThread);
      });
      expect(mockedApiClient.bootstrap).toHaveBeenCalledTimes(3);
      expect(mockedApiClient.bootstrap).toHaveBeenLastCalledWith('saved-token');

      mockedApiClient.bootstrap.mockResolvedValueOnce({
        ...enabled,
        threads: [
          {
            ...groupThread,
            groupMembershipStatus: 'removed',
            groupManagementRevision: 2,
          },
        ],
      });
      await ReactTestRenderer.act(async () => {
        await expect(
          currentSession!.loadApprovedGroupThread(groupThread.id),
        ).resolves.toBeNull();
      });

      await ReactTestRenderer.act(async () => {
        await currentSession!.incrementalSync();
      });
      expect(currentSession!.chatGroupJoinApprovalEnabled).toBe(false);
      mockedApiClient.sync.mockResolvedValueOnce({
        ...emptySync,
        chatGroupJoinApprovalEnabled: true,
      });
      await ReactTestRenderer.act(async () => {
        await currentSession!.incrementalSync();
      });
      expect(currentSession!.chatGroupJoinApprovalEnabled).toBe(true);

      const staleOpening = deferred<BootstrapDTO>();
      mockedApiClient.bootstrap.mockReturnValueOnce(staleOpening.promise);
      const reopening = currentSession!.loadApprovedGroupThread(groupThread.id);
      await ReactTestRenderer.act(async () => {
        await currentSession!.signOut();
        staleOpening.resolve({ ...enabled, threads: [groupThread] });
        await expect(reopening).resolves.toBeNull();
      });
      expect(currentSession!.chatGroupJoinApprovalEnabled).toBe(false);
    } finally {
      await ReactTestRenderer.act(async () => renderer.unmount());
    }
  });

  test('a group invitation received during bootstrap survives its earlier omission', async () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    const old = deferred<BootstrapDTO>();
    mockedApiClient.bootstrap.mockReturnValueOnce(old.promise);
    mockedApiClient.sync.mockResolvedValueOnce({
      ...emptySync,
      chatGroupManagementEnabled: true,
      threads: [groupThread],
    });
    const refreshing = currentSession!.refreshBootstrap();
    await ReactTestRenderer.act(async () => {
      await currentSession!.incrementalSync();
      old.resolve({ ...bootstrap, chatGroupManagementEnabled: true });
      await refreshing;
    });
    expect(currentSession!.threads).toMatchObject([groupThread]);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('a group removal notification during pending sync requests another pass and retains personal history', async () => {
    const history = {
      id: 'group-history',
      threadId: groupThread.id,
      senderName: 'Tester',
      senderType: 'user',
      content: 'Saved before removal',
    };
    mockedApiClient.bootstrap.mockResolvedValue({
      ...bootstrap,
      chatGroupManagementEnabled: true,
      threads: [groupThread],
      messagesByThread: { [groupThread.id]: [history] },
    });
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    const old = deferred<AppSyncDTO>();
    mockedApiClient.sync
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({
        ...emptySync,
        chatGroupManagementEnabled: true,
        threads: [
          {
            ...groupThread,
            groupManagementRevision: 2,
            groupMembershipStatus: 'removed',
            status: '已被移出群聊',
          },
        ],
      });
    const socket = MockWebSocket.instances.at(-1)!;
    await ReactTestRenderer.act(async () => {
      socket.emitReady();
      socket.emit({ type: 'threads.changed' });
      socket.emit({ type: 'threads.changed' });
      expect(mockedApiClient.sync).toHaveBeenCalledTimes(1);
      old.resolve({ ...emptySync, chatGroupManagementEnabled: true });
      await flushEffects();
    });
    expect(mockedApiClient.sync).toHaveBeenCalledTimes(2);
    expect(mockedApiClient.sync).toHaveBeenLastCalledWith(
      emptySync.serverTime,
      'saved-token',
    );
    expect(currentSession!.threads[0]).toMatchObject({
      groupManagementRevision: 2,
      groupMembershipStatus: 'removed',
      messages: [history],
    });
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  describe('realtime typing', () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    let changeAppState: (next: AppStateStatus) => void;
    let previousAppState: AppStateStatus;
    let socket: MockWebSocket;

    const directTyping = {
      type: 'thread.typing',
      threadId: 'direct-thread',
      userId: 'peer',
      displayName: '朋友',
      active: true,
      ttlMs: 6000,
    };

    beforeEach(async () => {
      jest.useFakeTimers({ doNotFake: ['setImmediate'] });
      previousAppState = AppState.currentState;
      AppState.currentState = 'active';
      jest
        .spyOn(AppState, 'addEventListener')
        .mockImplementation((_event, listener) => {
          changeAppState = listener;
          return { remove: jest.fn() };
        });
      mockedApiClient.bootstrap.mockResolvedValue({
        ...bootstrap,
        chatTypingEnabled: true,
      });
      mockedApiClient.sync.mockResolvedValue({
        ...emptySync,
        chatTypingEnabled: true,
      });
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<SessionHarness />);
        await flushEffects();
      });
      socket = MockWebSocket.instances[0];
      await ReactTestRenderer.act(async () => {
        currentSession!.setTypingThread('direct-thread', 'peer');
      });
    });

    afterEach(async () => {
      await ReactTestRenderer.act(async () => renderer?.unmount());
      AppState.currentState = previousAppState;
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    test('publishes only from the visible conversation and expires independently timed group participants', async () => {
      currentSession!.reportTyping('direct-thread', true);
      expect(socket.send).not.toHaveBeenCalled();
      await ReactTestRenderer.act(async () => {
        socket.emitReady();
        await flushEffects();
      });
      currentSession!.reportTyping('other-thread', true);
      currentSession!.reportTyping('direct-thread', true);
      expect(socket.send).toHaveBeenCalledTimes(1);
      expect(JSON.parse(socket.send.mock.calls[0][0])).toEqual({
        type: 'thread.typing',
        threadId: 'direct-thread',
        active: true,
      });

      await ReactTestRenderer.act(async () => {
        socket.emit({ ...directTyping, threadId: 'other-thread' });
        socket.emit({ ...directTyping, userId: 'not-the-peer' });
        socket.emit({ ...directTyping, ttlMs: 20_000 });
      });
      expect(currentSession!.typingSnapshot).toBeNull();
      await ReactTestRenderer.act(async () => {
        socket.emit(directTyping);
      });
      expect(currentSession!.typingSnapshot).toEqual({
        threadId: 'direct-thread',
        participants: [{ userId: 'peer', displayName: '朋友' }],
      });
      await ReactTestRenderer.act(async () => {
        socket.emit({ ...directTyping, active: false, ttlMs: 0 });
      });
      expect(currentSession!.typingSnapshot).toBeNull();

      await ReactTestRenderer.act(async () => {
        currentSession!.setTypingThread('group-thread');
        socket.emit({
          ...directTyping,
          threadId: 'group-thread',
          userId: bootstrap.user.id,
        });
        socket.emit({ ...directTyping, threadId: 'group-thread' });
        jest.advanceTimersByTime(3000);
        socket.emit({
          ...directTyping,
          threadId: 'group-thread',
          userId: 'another-member',
          displayName: '另一位成员',
        });
      });
      expect(JSON.parse(socket.send.mock.calls[1][0])).toEqual({
        type: 'thread.typing',
        threadId: 'direct-thread',
        active: false,
      });
      expect(
        currentSession!.typingSnapshot?.participants.map(
          ({ userId }) => userId,
        ),
      ).toEqual(['peer', 'another-member']);
      await ReactTestRenderer.act(async () => jest.advanceTimersByTime(3000));
      expect(
        currentSession!.typingSnapshot?.participants.map(
          ({ userId }) => userId,
        ),
      ).toEqual(['another-member']);
      await ReactTestRenderer.act(async () => jest.advanceTimersByTime(3000));
      expect(currentSession!.typingSnapshot).toBeNull();
    });

    test('stops on background and privacy changes and drops state across reconnect or account change', async () => {
      await ReactTestRenderer.act(async () => {
        socket.emitReady();
        await flushEffects();
        socket.emit(directTyping);
      });
      currentSession!.reportTyping('direct-thread', true);
      await ReactTestRenderer.act(async () => {
        changeAppState('background');
        socket.emit(directTyping);
        currentSession!.reportTyping('direct-thread', true);
      });
      expect(currentSession!.typingSnapshot).toBeNull();
      expect(socket.send).toHaveBeenCalledTimes(2);
      expect(JSON.parse(socket.send.mock.calls[1][0]).active).toBe(false);
      await ReactTestRenderer.act(async () => {
        changeAppState('active');
        socket.emit(directTyping);
      });
      currentSession!.reportTyping('direct-thread', true);
      await ReactTestRenderer.act(async () => {
        socket.emit({
          type: 'presence.changed',
          userId: bootstrap.user.id,
          presenceMode: 'hidden',
        });
        await flushEffects();
      });
      currentSession!.reportTyping('direct-thread', true);
      expect(socket.send).toHaveBeenCalledTimes(4);
      expect(JSON.parse(socket.send.mock.calls[3][0]).active).toBe(false);
      expect(currentSession!.typingSnapshot?.participants).toHaveLength(1);

      await ReactTestRenderer.act(async () => {
        socket.disconnect();
        socket.emit(directTyping);
        jest.advanceTimersByTime(1000);
      });
      const reconnectedSocket = MockWebSocket.instances[1];
      expect(currentSession!.typingSnapshot).toBeNull();
      await ReactTestRenderer.act(async () => {
        reconnectedSocket.emitReady();
        await flushEffects();
      });
      expect(reconnectedSocket.send).not.toHaveBeenCalled();
      const oldReportTyping = currentSession!.reportTyping;
      await ReactTestRenderer.act(async () => {
        await currentSession!.signOut();
        await currentSession!.signIn('user', 'password-for-test');
      });
      const newSessionSocket = MockWebSocket.instances[2];
      await ReactTestRenderer.act(async () => {
        newSessionSocket.emitReady();
        await flushEffects();
        oldReportTyping('direct-thread', true);
        reconnectedSocket.emit(directTyping);
      });
      expect(newSessionSocket.send).not.toHaveBeenCalled();
      expect(currentSession!.typingSnapshot).toBeNull();

      mockedApiClient.sync.mockResolvedValueOnce(emptySync);
      await ReactTestRenderer.act(async () => {
        newSessionSocket.emit(directTyping);
        await currentSession!.incrementalSync();
      });
      expect(currentSession!.chatTypingEnabled).toBe(false);
      await ReactTestRenderer.act(async () => {
        newSessionSocket.emit(directTyping);
        currentSession!.reportTyping('direct-thread', true);
      });
      expect(currentSession!.typingSnapshot).toBeNull();
      expect(newSessionSocket.send).not.toHaveBeenCalled();
    });
  });

  describe('ordinary chat history pages', () => {
    const latest = { ...deletionMessages[0], historyRevision: 0 };
    const older = {
      ...latest,
      id: 'd1000000-0000-4000-8000-000000000001',
      createdAt: '2024-01-01T00:00:00.000Z',
      content: 'Older message',
    };
    const page = (
      items: MessageDTO[],
      nextCursor: string | null,
    ): ChatHistoryPageDTO => ({
      items,
      historyRevision: 0,
      nextCursor,
    });
    let mounted: ReactTestRenderer.ReactTestRenderer;

    beforeEach(async () => {
      mockedApiClient.bootstrap.mockResolvedValue({
        ...deletionBootstrap,
        chatHistoryPaginationEnabled: true,
        threads: [
          { ...deletionThread, peerUserId: 'history-peer', historyRevision: 0 },
        ],
        messagesByThread: { [deletionThreadId]: [latest] },
      });
      await ReactTestRenderer.act(async () => {
        mounted = ReactTestRenderer.create(<SessionHarness />);
        await flushEffects();
      });
    });

    afterEach(async () => {
      await ReactTestRenderer.act(async () => mounted.unmount());
    });

    async function initialize() {
      mockedApiClient.messageHistory.mockResolvedValueOnce(
        page([latest], 'next'),
      );
      await ReactTestRenderer.act(async () => {
        await currentSession!.loadConversationHistory(deletionThreadId);
      });
    }

    test('isolates a search window and persists the oldest contiguous cursor', async () => {
      await initialize();
      mockedApiClient.messageHistory.mockResolvedValueOnce({
        ...page([older], null),
        hasNewer: true,
      });
      await ReactTestRenderer.act(async () => {
        const result = await currentSession!.loadConversationHistory(
          deletionThreadId,
          {
            around: older.id,
          },
        );
        expect(result.items.map(item => item.id)).toEqual([older.id]);
      });
      expect(currentSession!.threads[0].messages.map(item => item.id)).toEqual([
        latest.id,
      ]);
      mockedApiClient.messageHistory.mockResolvedValueOnce(page([older], null));
      await ReactTestRenderer.act(async () => {
        await currentSession!.loadConversationHistory(deletionThreadId, {
          before: 'next',
        });
      });
      expect(currentSession!.threads[0].messages.map(item => item.id)).toEqual([
        older.id,
        latest.id,
      ]);
      expect(currentSession!.threads[0].historyPage?.nextCursor).toBeNull();
      mockedApiClient.messageHistory.mockResolvedValueOnce(
        page([latest], 'next'),
      );
      await ReactTestRenderer.act(async () => {
        await currentSession!.refreshThreadMessages(deletionThreadId);
      });
      expect(mockedApiClient.messages).not.toHaveBeenCalled();
      expect(currentSession!.threads[0].historyPage?.nextCursor).toBeNull();
    });

    test('stores a moderator receipt for a message outside the live window', async () => {
      await initialize();
      const moderationReceipt = {
        ...older,
        recalledAt: '2026-01-01T00:00:00.000Z',
        content: '',
        metadata: { groupModeratedRecall: true as const },
      };
      mockedApiClient.recallMessage.mockResolvedValueOnce({
        message: moderationReceipt,
      });
      await ReactTestRenderer.act(async () => {
        await currentSession!.recallMessage(
          deletionThreadId,
          older.id,
          'moderation',
        );
      });
      expect(mockedApiClient.recallMessage).toHaveBeenLastCalledWith(
        deletionThreadId,
        older.id,
        'saved-token',
        'moderation',
      );
      expect(currentSession!.threads[0].messages.map(item => item.id)).toEqual([
        latest.id,
      ]);
      mockedApiClient.messageHistory.mockResolvedValueOnce(page([older], null));
      await ReactTestRenderer.act(async () => {
        await currentSession!.loadConversationHistory(deletionThreadId, {
          before: 'next',
        });
      });
      expect(currentSession!.threads[0].messages[0]).toMatchObject(
        moderationReceipt,
      );
    });

    test('applies recall corrections to an older page without exposing an unloaded row', async () => {
      await initialize();
      const socket = MockWebSocket.instances[0];
      await ReactTestRenderer.act(async () => {
        socket.emit({
          type: 'thread.message.updated',
          message: {
            ...older,
            recalledAt: '2026-01-01T00:00:00.000Z',
            content: '',
          },
        });
      });
      expect(currentSession!.threads[0].messages.map(item => item.id)).toEqual([
        latest.id,
      ]);
      mockedApiClient.messageHistory.mockResolvedValueOnce(page([older], null));
      await ReactTestRenderer.act(async () => {
        await currentSession!.loadConversationHistory(deletionThreadId, {
          before: 'next',
        });
      });
      expect(currentSession!.threads[0].messages[0]).toMatchObject({
        id: older.id,
        recalledAt: '2026-01-01T00:00:00.000Z',
        content: '',
      });
    });

    test('ignores an older page after the initiating route is gone', async () => {
      await initialize();
      const pending = deferred<ChatHistoryPageDTO>();
      mockedApiClient.messageHistory.mockReturnValueOnce(pending.promise);
      let visible = true;
      const request = currentSession!.loadConversationHistory(
        deletionThreadId,
        {
          before: 'next',
          isCurrent: () => visible,
        },
      );
      visible = false;
      pending.resolve(page([older], null));
      await expect(request).rejects.toMatchObject({
        code: 'CHAT_HISTORY_CANCELLED',
      });
      expect(currentSession!.threads[0].messages.map(item => item.id)).toEqual([
        latest.id,
      ]);
      expect(currentSession!.threads[0].historyPage?.nextCursor).toBe('next');
    });
  });

  describe('conversation management', () => {
    const state: ConversationStateDTO = {
      muted: false,
      pinned: false,
      manualUnread: false,
      hidden: false,
      historyRevision: 0,
      preferencesRevision: 1,
      unreadSequence: 0,
      readSequence: 0,
    };
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    let socket!: MockWebSocket;

    function emitState(patch: Partial<ConversationStateDTO>) {
      socket.emit({
        type: 'thread.management.changed',
        threadId: deletionThreadId,
        state: { ...state, ...patch },
      });
    }

    beforeEach(async () => {
      mockedApiClient.bootstrap.mockResolvedValue({
        ...deletionBootstrap,
        chatThreadManagementEnabled: true,
        threads: [{ ...deletionThread, ...state }],
      });
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<SessionHarness />);
        await flushEffects();
      });
      socket = MockWebSocket.instances[0];
    });

    afterEach(async () => {
      await ReactTestRenderer.act(async () => renderer.unmount());
    });

    test('holds the newest settings when an older local write returns late', async () => {
      expect(currentSession!.chatConversationManagementEnabled).toBe(true);
      const write = deferred<ConversationStateDTO>();
      mockedApiClient.threadState.mockResolvedValueOnce(state);
      mockedApiClient.updateThreadPreferences.mockReturnValueOnce(
        write.promise,
      );
      const update = currentSession!.setConversationPreferences(
        deletionThreadId,
        { pinned: true },
      );
      await ReactTestRenderer.act(async () => {
        await flushEffects();
        emitState({ preferencesRevision: 3, muted: true, manualUnread: true });
        write.resolve({ ...state, preferencesRevision: 2, pinned: true });
        await update;
      });
      expect(mockedApiClient.updateThreadPreferences).toHaveBeenCalledWith(
        deletionThreadId,
        { pinned: true, baseRevision: 1 },
        'saved-token',
      );
      expect(currentSession!.threads[0]).toMatchObject({
        muted: true,
        pinned: false,
        manualUnread: true,
        preferencesRevision: 3,
      });
    });

    test('preserves hidden history and revives with a strictly newer live message', async () => {
      const hidden = { ...state, hidden: true, preferencesRevision: 2 };
      mockedApiClient.hideConversation.mockResolvedValueOnce(hidden);
      await ReactTestRenderer.act(async () => {
        await currentSession!.hideConversation(deletionThreadId);
      });
      expect(mockedApiClient.hideConversation).toHaveBeenCalledWith(
        deletionThreadId,
        1,
        'saved-token',
      );
      expect(currentSession!.threads[0].hidden).toBe(true);
      expect(currentSession!.threads[0].messages).toHaveLength(3);

      const nextMessage = {
        ...deletionMessages[2],
        id: 'message-after-hide',
        content: 'New message after hide',
        createdAt: '2026-07-10T07:00:00.000Z',
      };
      await ReactTestRenderer.act(async () => {
        socket.emit({
          type: 'thread.message',
          message: { ...nextMessage, threadPreferencesRevision: 2 },
        });
        socket.emit({
          type: 'thread.message.updated',
          message: {
            ...nextMessage,
            recalledAt: nextMessage.createdAt,
            threadPreferencesRevision: 3,
          },
        });
      });
      expect(currentSession!.threads[0].hidden).toBe(true);
      await ReactTestRenderer.act(async () => {
        socket.emit({
          type: 'thread.message',
          message: {
            ...nextMessage,
            id: 'live-message-after-hide',
            threadPreferencesRevision: 3,
          },
        });
        emitState(hidden);
      });
      expect(currentSession!.threads[0].hidden).toBe(false);
      await ReactTestRenderer.act(async () => {
        emitState({ hidden: true, preferencesRevision: 4 });
      });
      expect(currentSession!.threads[0].hidden).toBe(true);
    });

    test('clears loaded history and keeps post-clear messages when a stale fetch returns', async () => {
      const read = deferred<MessageDTO[]>();
      mockedApiClient.messages.mockReturnValueOnce(read.promise);
      const staleFetch =
        currentSession!.refreshThreadMessages(deletionThreadId);
      const newState = { ...state, preferencesRevision: 2, historyRevision: 1 };
      mockedApiClient.clearConversationHistory.mockResolvedValueOnce(newState);
      await ReactTestRenderer.act(async () => {
        await currentSession!.clearConversationHistory(deletionThreadId);
      });
      expect(mockedApiClient.clearConversationHistory).toHaveBeenCalledWith(
        deletionThreadId,
        1,
        'saved-token',
      );
      expect(currentSession!.threads[0]).toMatchObject({
        messages: [],
        lastContent: '',
        lastMessageAt: null,
        historyRevision: 1,
      });

      const message = {
        ...deletionMessages[2],
        id: 'new-history-message',
        content: 'New history',
        createdAt: '2026-07-10T07:00:00.000Z',
        historyRevision: 1,
        threadPreferencesRevision: 2,
      };
      mockedApiClient.sync.mockResolvedValueOnce({
        ...emptySync,
        chatThreadManagementEnabled: true,
        threads: [{ ...deletionThread, ...state }],
        messagesByThread: { [deletionThreadId]: deletionMessages },
      });
      await ReactTestRenderer.act(async () => {
        socket.emit({ type: 'thread.message', message });
        read.resolve(deletionMessages);
        await staleFetch;
        await currentSession!.incrementalSync();
      });
      expect(currentSession!.threads[0]).toMatchObject({
        messages: [{ id: message.id }],
        lastContent: message.content,
        lastMessageAt: message.createdAt,
        historyRevision: 1,
      });
    });

    test('marks the authoritative unread position without consuming a later delivery', async () => {
      const latest = {
        ...state,
        manualUnread: true,
        unreadSequence: 4,
        readSequence: 1,
        preferencesRevision: 3,
      };
      const read = deferred<ConversationStateDTO & { ok: boolean }>();
      mockedApiClient.threadState.mockResolvedValueOnce(latest);
      mockedApiClient.markThreadRead.mockReturnValueOnce(read.promise);
      const mark = currentSession!.markConversationRead(deletionThreadId);
      await ReactTestRenderer.act(async () => {
        await flushEffects();
        socket.emit({
          type: 'thread.message',
          message: { ...deletionMessages[2], unreadSequence: 5 },
        });
        read.resolve({
          ...latest,
          ok: true,
          manualUnread: false,
          readSequence: 4,
          preferencesRevision: 4,
        });
        await mark;
      });
      expect(mockedApiClient.markThreadRead).toHaveBeenCalledWith(
        deletionThreadId,
        'saved-token',
        4,
        3,
      );
      expect(currentSession!.threads[0]).toMatchObject({
        unreadSequence: 5,
        readSequence: 4,
        unreadCount: 1,
        manualUnread: false,
      });
    });

    test.each([
      {
        label: 'revision conflict',
        failure: new MiaoxunApiError('会话设置已更新', {
          status: 409,
          code: 'THREAD_PREFERENCES_CHANGED',
        }),
        historyRevision: 0,
      },
      {
        label: 'lost write receipt',
        failure: new MiaoxunApiError('请求超时', {
          isNetworkError: true,
          isTimeout: true,
        }),
        historyRevision: 1,
      },
    ])(
      'refreshes state after $label without repeating clear',
      async ({ failure, historyRevision }) => {
        mockedApiClient.clearConversationHistory.mockRejectedValueOnce(failure);
        mockedApiClient.threadState.mockResolvedValueOnce({
          ...state,
          preferencesRevision: 2,
          historyRevision,
        });
        await ReactTestRenderer.act(async () => {
          await expect(
            currentSession!.clearConversationHistory(deletionThreadId),
          ).rejects.toBe(failure);
        });
        expect(mockedApiClient.clearConversationHistory).toHaveBeenCalledTimes(
          1,
        );
        expect(mockedApiClient.threadState).toHaveBeenCalledTimes(1);
        expect(currentSession!.threads[0].historyRevision).toBe(
          historyRevision,
        );
        expect(currentSession!.threads[0].messages).toHaveLength(
          historyRevision ? 0 : 3,
        );
      },
    );
  });

  test('batch deletes only confirmed results and suppresses messages from an older fetch', async () => {
    mockedApiClient.bootstrap.mockResolvedValue(deletionBootstrap);
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    expect(currentSession!.chatBatchDeleteEnabled).toBe(true);
    const [unavailable, alreadyDeleted, deleted] = deletionMessages;
    const messageIds = deletionMessages.map(message => message.id);
    const results = [
      { messageId: unavailable.id, status: 'unavailable' },
      { messageId: alreadyDeleted.id, status: 'already_deleted' },
      { messageId: deleted.id, status: 'deleted' },
    ] as const;
    const write =
      deferred<Awaited<ReturnType<typeof apiClient.batchDeleteMessages>>>();
    const read = deferred<MessageDTO[]>();
    mockedApiClient.batchDeleteMessages.mockReturnValueOnce(write.promise);
    mockedApiClient.messages.mockReturnValueOnce(read.promise);
    const staleRead = currentSession!.refreshThreadMessages(deletionThread.id);
    const pending = currentSession!.batchDeleteMessages(
      deletionThread.id,
      messageIds,
    );
    expect(currentSession!.threads[0].messages).toHaveLength(3);
    await ReactTestRenderer.act(async () => {
      write.resolve({ results: [...results] });
      await expect(pending).resolves.toEqual(results);
    });
    expect(mockedApiClient.batchDeleteMessages).toHaveBeenCalledWith(
      deletionThread.id,
      messageIds,
      'saved-token',
    );
    await ReactTestRenderer.act(async () => {
      read.resolve(deletionMessages);
      await staleRead;
    });
    expect(currentSession!.threads[0]).toMatchObject({
      lastContent: unavailable.content,
      lastMessageAt: unavailable.createdAt,
      messages: [{ id: unavailable.id }],
    });
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('remembers a confirmed single delete before an earlier history response arrives', async () => {
    mockedApiClient.bootstrap.mockResolvedValue(deletionBootstrap);
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });

    const [first, second, third] = deletionMessages;
    mockedApiClient.deleteMessage.mockResolvedValueOnce({ ok: false });
    await expect(
      currentSession!.deleteMessage(deletionThreadId, third.id),
    ).rejects.toThrow('删除消息未获确认');
    expect(
      currentSession!.getDeletedMessageIds(deletionThreadId),
    ).toBeUndefined();
    expect(currentSession!.threads[0].messages).toHaveLength(3);

    const read = deferred<MessageDTO[]>();
    const write =
      deferred<Awaited<ReturnType<typeof apiClient.deleteMessage>>>();
    mockedApiClient.messages.mockReturnValueOnce(read.promise);
    mockedApiClient.deleteMessage.mockReturnValueOnce(write.promise);
    const pendingRead = currentSession!.refreshThreadMessages(deletionThreadId);
    const pendingDelete = currentSession!.deleteMessage(
      deletionThreadId,
      third.id,
    );
    expect(
      currentSession!.getDeletedMessageIds(deletionThreadId),
    ).toBeUndefined();
    await ReactTestRenderer.act(async () => {
      write.resolve({ ok: true });
      await pendingDelete;
    });
    expect(currentSession!.getDeletedMessageIds(deletionThreadId)).toEqual(
      new Set([third.id]),
    );
    expect(mockedApiClient.deleteMessage).toHaveBeenLastCalledWith(
      deletionThreadId,
      third.id,
      'saved-token',
    );

    await ReactTestRenderer.act(async () => {
      read.resolve(deletionMessages);
      await pendingRead;
    });
    expect(currentSession!.threads[0]).toMatchObject({
      lastContent: second.content,
      lastMessageAt: second.createdAt,
      messages: [{ id: first.id }, { id: second.id }],
    });
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('reconciles message deletion events and catches up after a full bootstrap refresh', async () => {
    mockedApiClient.bootstrap.mockResolvedValue(deletionBootstrap);
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    const [first, second, third] = deletionMessages;
    const socket = MockWebSocket.instances[0];
    const readDeletedIds = currentSession!.getDeletedMessageIds;
    const read = deferred<MessageDTO[]>();
    mockedApiClient.messages.mockReturnValueOnce(read.promise);
    const staleRead = currentSession!.refreshThreadMessages(deletionThreadId);
    await ReactTestRenderer.act(async () => {
      socket.emit({
        type: 'thread.messages.deleted',
        threadId: deletionThread.id,
        messageIds: [third.id],
      });
    });
    expect(currentSession!.threads[0].lastContent).toBe(second.content);
    const originalIds = currentSession!.getDeletedMessageIds(deletionThreadId);
    const unloadedId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9';
    await ReactTestRenderer.act(async () => {
      socket.emit({
        type: 'thread.messages.deleted',
        threadId: deletionThreadId,
        messageIds: [unloadedId],
      });
      read.resolve(deletionMessages);
      await staleRead;
    });
    expect(originalIds).toEqual(new Set([third.id]));
    expect(readDeletedIds(deletionThreadId)).toEqual(
      new Set([third.id, unloadedId]),
    );
    expect(
      currentSession!.threads[0].messages.map(message => message.id),
    ).toEqual([first.id, second.id]);

    mockedApiClient.bootstrap.mockResolvedValueOnce({
      ...deletionBootstrap,
      serverTime: '2026-07-10T06:01:00.000Z',
      threads: [
        {
          ...deletionThread,
          lastMessageAt: first.createdAt,
          lastContent: first.content,
        },
      ],
      messagesByThread: { [deletionThread.id]: [first] },
    });
    mockedApiClient.sync.mockResolvedValueOnce({
      ...emptySync,
      chatBatchDeleteEnabled: true,
      deletedMessageIdsByThread: { [deletionThread.id]: [second.id] },
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.refreshBootstrap();
      await currentSession!.incrementalSync();
    });
    expect(mockedApiClient.sync).toHaveBeenCalledWith(
      bootstrap.serverTime,
      'saved-token',
    );
    expect(
      currentSession!.threads[0].messages.map(message => message.id),
    ).toEqual([first.id]);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('a late batch response cannot affect a signed-in account after an account switch', async () => {
    mockedApiClient.bootstrap.mockResolvedValue(deletionBootstrap);
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    const [{ id: messageId }] = deletionMessages;
    const write =
      deferred<Awaited<ReturnType<typeof apiClient.batchDeleteMessages>>>();
    mockedApiClient.batchDeleteMessages.mockReturnValueOnce(write.promise);
    const pending = currentSession!.batchDeleteMessages(deletionThread.id, [
      messageId,
    ]);
    await ReactTestRenderer.act(async () => {
      await currentSession!.signOut();
    });
    expect(currentSession!.chatBatchDeleteEnabled).toBe(false);
    await ReactTestRenderer.act(async () => {
      await currentSession!.signIn('new-account', 'test-only-password');
    });
    expect(currentSession!.token).toBe('new-token');
    await ReactTestRenderer.act(async () => {
      write.resolve({ results: [{ messageId, status: 'deleted' }] });
      await expect(pending).rejects.toThrow('登录账号已切换');
    });
    expect(currentSession!.threads[0].messages).toHaveLength(3);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('a late single deletion response cannot remove a row after an account switch', async () => {
    mockedApiClient.bootstrap.mockResolvedValue(deletionBootstrap);
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });

    const [{ id: messageId }] = deletionMessages;
    const write =
      deferred<Awaited<ReturnType<typeof apiClient.deleteMessage>>>();
    mockedApiClient.deleteMessage.mockReturnValueOnce(write.promise);
    const oldAccountWrite = currentSession!.deleteMessage(
      deletionThreadId,
      messageId,
    );
    await ReactTestRenderer.act(async () => {
      await currentSession!.signOut();
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.signIn('new-account', 'test-only-password');
    });
    expect(currentSession!.token).toBe('new-token');
    await ReactTestRenderer.act(async () => {
      write.resolve({ ok: true });
      await expect(oldAccountWrite).rejects.toThrow('登录账号已切换');
    });
    expect(
      currentSession!.getDeletedMessageIds(deletionThreadId),
    ).toBeUndefined();
    expect(currentSession!.threads[0].messages).toHaveLength(3);
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('content preview references survive bootstrap, incremental sync and realtime then disappear after recall', async () => {
    const thread = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      title: '漫画',
      avatarText: '漫',
      agentId: 'comic-diary',
      kind: 'agent',
      pinned: false,
      lastContent: '',
      unreadCount: 0,
    };
    const reference = {
      version: 1 as const,
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    };
    const message = {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      threadId: thread.id,
      senderType: 'agent',
      senderName: '漫画',
      content: '请确认故事',
      metadata: { contentPreview: reference },
    };
    mockedApiClient.bootstrap.mockResolvedValue({
      ...bootstrap,
      contracts: { aiTasks: 1, chatContent: 1 },
      threads: [thread],
      messagesByThread: { [thread.id]: [message] },
    });
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    expect(
      currentSession!.threads[0].messages[0].metadata?.contentPreview,
    ).toEqual(reference);
    const syncMessage = {
      ...message,
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    };
    mockedApiClient.sync.mockResolvedValue({
      threads: [thread],
      messagesByThread: { [thread.id]: [syncMessage] },
      notices: [],
      unreadNoticeCount: 0,
      products: [],
      entitlements: [],
      catalogRevision: 'catalog-empty',
      catalogStatus: 'ready',
      serverTime: '2026-07-10T06:00:02.000Z',
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.incrementalSync();
    });
    expect(
      currentSession!.threads[0].messages.find(
        item => item.id === syncMessage.id,
      )?.metadata?.contentPreview,
    ).toEqual(reference);
    const live = { ...message, id: 'ffffffff-ffff-4fff-8fff-ffffffffffff' };
    await ReactTestRenderer.act(async () => {
      MockWebSocket.instances[0].emit({
        type: 'thread.message',
        message: live,
      });
    });
    expect(
      currentSession!.threads[0].messages.find(item => item.id === live.id)
        ?.metadata?.contentPreview,
    ).toEqual(reference);
    await ReactTestRenderer.act(async () => {
      MockWebSocket.instances[0].emit({
        type: 'thread.message.updated',
        message: { ...live, recalledAt: '2026-07-10T06:00:03.000Z' },
      });
    });
    const recalled = currentSession!.threads[0].messages.find(
      item => item.id === live.id,
    )!;
    expect(
      contentPreviewReference(recalled, thread.id, 'comic-diary'),
    ).toBeNull();
    await ReactTestRenderer.act(async () => renderer.unmount());
  });

  test('old bootstrap keeps login available while AI contract follows refresh and account changes', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    expect(currentSession?.user?.id).toBe(bootstrap.user.id);
    expect(() => assertAIContract('saved-token')).toThrow('当前服务器不支持');
    mockedApiClient.bootstrap.mockResolvedValue({
      ...bootstrap,
      contracts: { aiTasks: 1 },
    });
    await ReactTestRenderer.act(async () => {
      await currentSession?.refreshBootstrap();
    });
    expect(() => assertAIContract('saved-token')).not.toThrow();
    mockedApiClient.bootstrap.mockResolvedValue(bootstrap);
    await ReactTestRenderer.act(async () => {
      await currentSession?.signIn('fixed-user', 'test-only-password');
    });
    expect(currentSession?.token).toBe('new-token');
    expect(() => assertAIContract('saved-token')).toThrow();
    expect(() => assertAIContract('new-token')).toThrow();
    await ReactTestRenderer.act(async () => renderer!.unmount());
  });

  test('a bootstrap started before a station mutation cannot erase the newer content', async () => {
    const pendingBootstrap = deferred<BootstrapDTO>();
    const localPost = {
      id: 'local-post',
      userId: 'user-1',
      body: 'Local post',
      locationLabel: '',
      visibility: 'public' as const,
      agentCapabilities: [],
      media: [],
      commentCount: 0,
      likeCount: 0,
      favoriteCount: 0,
      likedByMe: false,
      favoritedByMe: false,
      createdAt: '2026-07-10T06:00:02.000Z',
    };
    mockedApiClient.createStationPost.mockResolvedValueOnce(localPost);
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    mockedApiClient.bootstrap.mockReturnValueOnce(pendingBootstrap.promise);

    let refreshing!: Promise<void>;
    ReactTestRenderer.act(() => {
      refreshing = currentSession!.refreshBootstrap();
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.createStationPost({ body: localPost.body });
    });
    expect(currentSession?.stationContent.posts.map(post => post.id)).toEqual([
      localPost.id,
    ]);

    await ReactTestRenderer.act(async () => {
      pendingBootstrap.resolve({
        ...bootstrap,
        serverTime: '2026-07-10T06:00:03.000Z',
        stationContent: { ...bootstrap.stationContent, posts: [] },
      });
      await refreshing;
    });
    expect(currentSession?.stationContent.posts.map(post => post.id)).toEqual([
      localPost.id,
    ]);
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('connection.ready catches up once without rebuilding the socket', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });

    expect(MockWebSocket.instances).toHaveLength(1);

    await ReactTestRenderer.act(async () => {
      MockWebSocket.instances[0].emitReady();
      await flushEffects();
    });

    expect(mockedApiClient.bootstrap).toHaveBeenCalledTimes(1);
    expect(mockedApiClient.sync).toHaveBeenCalledTimes(1);
    expect(mockedApiClient.sync).toHaveBeenCalledWith(
      bootstrap.serverTime,
      'saved-token',
    );
    expect(MockWebSocket.instances).toHaveLength(1);

    await ReactTestRenderer.act(() => {
      renderer?.unmount();
    });
  });

  test('group approval realtime events refresh the task queue without a global toast', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      MockWebSocket.instances[0]?.emitReady();
      await flushEffects();
    });
    const invalidate = jest.spyOn(mobileQueryClient, 'invalidateQueries');
    const syncCount = mockedApiClient.sync.mock.calls.length;
    try {
      await ReactTestRenderer.act(async () => {
        MockWebSocket.instances[0].emit({
          type: 'notification.changed',
          reason: 'group.join.queue.changed',
          title: null,
          body: null,
        });
        await flushEffects();
      });
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ['group-join-tasks', 'approvals'],
      });
      expect(currentSession?.realtimeNotificationNotice).toBeNull();
      expect(mockedApiClient.sync).toHaveBeenCalledTimes(syncCount);
    } finally {
      invalidate.mockRestore();
      await ReactTestRenderer.act(() => renderer?.unmount());
    }
  });

  test('incremental sync refreshes the Agent catalogue without expanding ownership', async () => {
    const initialAgent: AgentDTO = {
      key: 'site-builder',
      name: '建站',
      version: '0.1.0',
      category: 'station-builder',
      identity: {
        avatarKind: 'agent-mark' as const,
        mark: '测',
        shape: 'circle' as const,
        colors: {
          background: '#123456',
          foreground: '#ffffff',
          accent: '#abcdef',
        },
      },
      description: '旧描述',
      capabilities: [],
      permissions: ['station:read'],
      published: true,
      status: 'registered',
    };
    const newlyPublished: AgentDTO = {
      key: 'comic-diary',
      name: '漫画日记',
      version: '0.1.0',
      category: 'creative',
      identity: {
        avatarKind: 'agent-mark' as const,
        mark: '测',
        shape: 'circle' as const,
        colors: {
          background: '#123456',
          foreground: '#ffffff',
          accent: '#abcdef',
        },
      },
      description: '后台刚刚上架',
      capabilities: [],
      permissions: ['station:read'],
      published: true,
      status: 'registered',
    };
    const owned: OwnedAgentDTO = {
      id: initialAgent.key,
      name: initialAgent.name,
      description: initialAgent.description,
      category: initialAgent.category,
      identity: {
        avatarKind: 'agent-mark' as const,
        mark: '测',
        shape: 'circle' as const,
        colors: {
          background: '#123456',
          foreground: '#ffffff',
          accent: '#abcdef',
        },
      },
      enabled: true,
      grantedScopes: initialAgent.permissions,
      published: true,
    };
    mockedApiClient.bootstrap.mockResolvedValueOnce({
      ...bootstrap,
      agents: { registered: [initialAgent], owned: [owned] },
    });
    mockedApiClient.sync.mockResolvedValueOnce({
      threads: [],
      messagesByThread: {},
      notices: [],
      unreadNoticeCount: 0,
      products: [],
      entitlements: [],
      catalogRevision: 'catalog-empty',
      catalogStatus: 'ready',
      agents: {
        registered: [initialAgent, newlyPublished],
        owned: [{ ...owned, name: '后台更新后的名称' }],
      },
      serverTime: '2026-07-10T06:00:04.000Z',
    });
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    expect(currentSession?.agents.map(agent => agent.key)).toEqual([
      initialAgent.key,
    ]);
    expect(currentSession?.ownedAgents[0]?.name).toBe(initialAgent.name);

    await ReactTestRenderer.act(async () => {
      await currentSession?.incrementalSync();
    });
    expect(currentSession?.agents.map(agent => agent.key)).toEqual([
      initialAgent.key,
      newlyPublished.key,
    ]);
    expect(currentSession?.ownedAgents[0]?.name).toBe('后台更新后的名称');
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('bootstrap and incremental sync expose the published product catalog and entitlement state', async () => {
    const product: ProductCatalogProductDTO = {
      id: 'product-1',
      productKey: 'site-builder',
      version: '1.0.0',
      displayName: '建站 Agent',
      description: '已发布能力',
      supportedPlatforms: ['ios'],
      status: 'published',
      productVersionId: 'product-version-1',
      contractHash: 'contract-1',
      dependencies: [],
    };
    const entitlement: ProductEntitlementDTO = {
      id: 'entitlement-1',
      productId: product.id,
      productVersionId: product.productVersionId!,
      productKey: product.productKey,
      version: product.version!,
      status: 'enabled',
      grantedScopes: ['station:read'],
      contractHash: product.contractHash,
      consentVersion: 'consent-1',
      unavailableReason: null,
    };
    mockedApiClient.bootstrap.mockResolvedValueOnce({
      ...bootstrap,
      products: [product],
      entitlements: [entitlement],
      catalogRevision: 'catalog-1',
    });
    mockedApiClient.sync.mockResolvedValueOnce({
      threads: [],
      messagesByThread: {},
      notices: [],
      unreadNoticeCount: 0,
      products: [],
      entitlements: [{ ...entitlement, status: 'disabled' }],
      catalogRevision: 'catalog-2',
      catalogStatus: 'ready',
      serverTime: '2026-07-10T06:00:05.000Z',
    });
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    expect(currentSession?.products).toEqual([product]);
    expect(currentSession?.entitlements).toEqual([entitlement]);
    expect(currentSession?.catalogRevision).toBe('catalog-1');

    await ReactTestRenderer.act(async () => {
      await currentSession?.incrementalSync();
    });
    expect(currentSession?.products).toEqual([]);
    expect(currentSession?.entitlements[0]?.status).toBe('disabled');
    expect(currentSession?.catalogRevision).toBe('catalog-2');
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('an authorization already in flight stays deduplicated after its workspace remounts', async () => {
    const initial = authorizationBootstrap();
    const grant = accessGrant(initial.agents.registered[1]);
    const patch = deferred<OwnedAgentDTO>();
    mockedApiClient.bootstrap.mockResolvedValue(initial);
    mockedApiClient.setAgentEnabled.mockReturnValueOnce(patch.promise);
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <SessionHarness workspaceKey="first" />,
      );
      await flushEffects();
    });
    let first!: Promise<OwnedAgentDTO>;
    ReactTestRenderer.act(() => {
      first = currentWorkspaceAccess!(
        'site-builder',
        true,
        ['station:read'],
        undefined,
        'product-version-site-builder',
      );
    });
    await ReactTestRenderer.act(async () => {
      renderer?.update(<SessionHarness workspaceKey="remounted" />);
      await flushEffects();
    });
    await ReactTestRenderer.act(async () => {
      await expect(
        currentWorkspaceAccess!(
          'site-builder',
          true,
          ['station:read'],
          undefined,
          'product-version-site-builder',
        ),
      ).rejects.toThrow('授权正在更新');
    });
    expect(mockedApiClient.setAgentEnabled).toHaveBeenCalledTimes(1);
    mockedApiClient.bootstrap.mockResolvedValue({
      ...initial,
      agents: { ...initial.agents, owned: [grant] },
    });
    await ReactTestRenderer.act(async () => {
      patch.resolve(grant);
      await first;
    });
    expect(currentSession?.ownedAgents).toEqual([grant]);
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('enabling without explicitly confirmed scopes is rejected before any network consent or PATCH', async () => {
    mockedApiClient.bootstrap.mockResolvedValue(authorizationBootstrap());
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    await ReactTestRenderer.act(async () => {
      await expect(
        currentSession!.setAgentEnabled('album-manager', true),
      ).rejects.toThrow('查看并确认');
    });
    expect(mockedAlbumConsent).not.toHaveBeenCalled();
    expect(mockedApiClient.setAgentEnabled).not.toHaveBeenCalled();
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('missing or stale product version is rejected before cloud consent or authorization PATCH', async () => {
    mockedApiClient.bootstrap.mockResolvedValue(authorizationBootstrap());
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    for (const productVersionId of [undefined, 'stale-product-version']) {
      await expect(
        currentSession!.setAgentEnabled(
          'album-manager',
          true,
          ['album:read'],
          undefined,
          productVersionId,
        ),
      ).rejects.toThrow('确认当前产品版本');
    }
    expect(mockedAlbumConsent).not.toHaveBeenCalled();
    expect(mockedApiClient.setAgentEnabled).not.toHaveBeenCalled();
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('confirmed exact enabled product can be added beside another Agent product publication', async () => {
    const initial = authorizationBootstrap();
    const selected = initial.products[1];
    const other = {
      ...selected,
      id: 'other-site-product',
      productVersionId: 'other-site-version',
    };
    const grant = accessGrant(initial.agents.registered[1]);
    initial.products = [other, ...initial.products];
    initial.entitlements = [
      {
        id: 'selected-site-entitlement',
        productId: selected.id,
        productVersionId: selected.productVersionId!,
        productKey: selected.productKey,
        version: selected.version!,
        status: 'enabled',
        grantedScopes: grant.grantedScopes,
        contractHash: selected.contractHash,
        consentVersion: 'explicit-test-consent',
        unavailableReason: null,
      },
    ];
    mockedApiClient.bootstrap.mockResolvedValue(initial);
    mockedApiClient.setAgentEnabled.mockResolvedValueOnce(grant);
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    try {
      await ReactTestRenderer.act(async () => {
        await expect(
          currentSession!.setAgentEnabled(
            'site-builder',
            true,
            ['station:read'],
            undefined,
            selected.productVersionId!,
          ),
        ).resolves.toEqual(grant);
      });
      expect(mockedApiClient.setAgentEnabled).toHaveBeenCalledWith(
        'saved-token',
        'site-builder',
        true,
        undefined,
        expect.any(String),
        ['station:read'],
        selected.productVersionId,
      );
    } finally {
      await ReactTestRenderer.act(() => renderer?.unmount());
    }
  });

  test('removal carries only the explicitly confirmed product version to the API', async () => {
    const initial = authorizationBootstrap();
    const selected = initial.products[1];
    const grant = {
      ...accessGrant(initial.agents.registered[1]),
      enabled: false,
      grantedScopes: [],
    };
    initial.products = [
      {
        ...selected,
        id: 'other-site-product',
        productVersionId: 'other-site-version',
      },
      ...initial.products,
    ];
    initial.entitlements = [
      {
        id: 'selected-site-entitlement',
        productId: selected.id,
        productVersionId: selected.productVersionId!,
        productKey: selected.productKey,
        version: selected.version!,
        status: 'enabled',
        grantedScopes: ['station:read'],
        contractHash: selected.contractHash,
        consentVersion: 'explicit-test-consent',
        unavailableReason: null,
      },
    ];
    mockedApiClient.bootstrap.mockResolvedValue(initial);
    mockedApiClient.setAgentEnabled.mockResolvedValueOnce(grant);
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    try {
      await ReactTestRenderer.act(async () => {
        await expect(
          currentSession!.setAgentEnabled(
            'site-builder',
            false,
            [],
            undefined,
            selected.productVersionId!,
          ),
        ).resolves.toEqual(grant);
      });
      expect(mockedApiClient.setAgentEnabled).toHaveBeenCalledWith(
        'saved-token',
        'site-builder',
        false,
        undefined,
        expect.any(String),
        [],
        selected.productVersionId,
      );
    } finally {
      await ReactTestRenderer.act(() => renderer?.unmount());
    }
  });

  test('removal rejects a version different from the current explicit selection', async () => {
    mockedApiClient.bootstrap.mockResolvedValue(authorizationBootstrap());
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    try {
      await expect(
        currentSession!.setAgentEnabled(
          'site-builder',
          false,
          [],
          undefined,
          'another-product-version',
        ),
      ).rejects.toThrow('产品版本');
      expect(mockedApiClient.setAgentEnabled).not.toHaveBeenCalled();
    } finally {
      await ReactTestRenderer.act(() => renderer?.unmount());
    }
  });

  test('removal accepts the existing old product version and rejects its unconsented successor', async () => {
    const initial = authorizationBootstrap();
    const previous = initial.products[1];
    initial.products[1] = {
      ...previous,
      version: '2.0.0',
      productVersionId: 'new-unconsented-version',
    };
    initial.entitlements = [
      {
        id: 'previous-grant',
        productId: previous.id,
        productKey: previous.productKey,
        productVersionId: previous.productVersionId!,
        version: previous.version!,
        status: 'reconsent_required',
        grantedScopes: ['station:read'],
        contractHash: previous.contractHash,
        consentVersion: 'previous-explicit-consent',
        unavailableReason: null,
      },
    ];
    const removed = {
      ...accessGrant(initial.agents.registered[1]),
      enabled: false,
      grantedScopes: [],
    };
    mockedApiClient.bootstrap.mockResolvedValue(initial);
    mockedApiClient.setAgentEnabled.mockResolvedValueOnce(removed);
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    try {
      await expect(
        currentSession!.setAgentEnabled(
          'site-builder',
          false,
          [],
          undefined,
          'new-unconsented-version',
        ),
      ).rejects.toThrow('产品版本');
      expect(mockedApiClient.setAgentEnabled).not.toHaveBeenCalled();
      await ReactTestRenderer.act(async () => {
        await expect(
          currentSession!.setAgentEnabled(
            'site-builder',
            false,
            [],
            undefined,
            previous.productVersionId!,
          ),
        ).resolves.toEqual(removed);
      });
      expect(mockedApiClient.setAgentEnabled).toHaveBeenCalledWith(
        'saved-token',
        'site-builder',
        false,
        undefined,
        expect.any(String),
        [],
        previous.productVersionId,
      );
    } finally {
      await ReactTestRenderer.act(() => renderer?.unmount());
    }
  });

  test('confirmed scopes are copied before cloud consent and never expanded by a caller mutation', async () => {
    const initial = authorizationBootstrap();
    const grant = accessGrant(initial.agents.registered[0]);
    const consent = deferred<'media-retrieval-consent-v1'>();
    mockedApiClient.bootstrap.mockResolvedValue(initial);
    mockedAlbumConsent.mockReturnValueOnce(consent.promise);
    mockedApiClient.setAgentEnabled.mockResolvedValueOnce(grant);
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    const approved = ['album:read'];
    let authorization!: Promise<OwnedAgentDTO>;
    ReactTestRenderer.act(() => {
      authorization = currentSession!.setAgentEnabled(
        'album-manager',
        true,
        approved,
        'media-retrieval-consent-v1',
        'product-version-album-manager',
      );
    });
    approved.push('files:read');
    expect(mockedAlbumConsent).toHaveBeenCalledWith(
      'saved-token',
      'zh',
      expect.any(Function),
      'media-retrieval-consent-v1',
    );
    await ReactTestRenderer.act(async () => {
      consent.resolve('media-retrieval-consent-v1');
      await authorization;
    });
    expect(mockedApiClient.setAgentEnabled).toHaveBeenCalledWith(
      'saved-token',
      'album-manager',
      true,
      'media-retrieval-consent-v1',
      expect.any(String),
      ['album:read'],
      'product-version-album-manager',
    );
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('registry or ownership changes during cloud consent invalidate the authorization', async () => {
    const initial = authorizationBootstrap();
    const grant = accessGrant(initial.agents.registered[0]);
    const consent = deferred<'media-retrieval-consent-v1'>();
    mockedApiClient.bootstrap.mockResolvedValue(initial);
    mockedAlbumConsent.mockReturnValueOnce(consent.promise);
    mockedApiClient.setAgentEnabled.mockResolvedValueOnce(grant);
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    const approvedScopes = ['album:read'];
    let authorization!: Promise<OwnedAgentDTO>;
    ReactTestRenderer.act(() => {
      authorization = currentSession!.setAgentEnabled(
        'album-manager',
        true,
        approvedScopes,
        undefined,
        'product-version-album-manager',
      );
    });
    approvedScopes.push('files:read');
    const newer = {
      ...initial,
      agents: {
        registered: initial.agents.registered.map(agent =>
          agent.key === 'album-manager'
            ? {
                ...agent,
                version: '0.2.4',
                permissions: ['album:read', 'files:read'],
              }
            : agent,
        ),
        owned: [grant],
      },
    };
    mockedApiClient.bootstrap.mockResolvedValue(newer);
    await ReactTestRenderer.act(async () => {
      await currentSession!.refreshBootstrap();
    });
    expect(
      currentSession?.agents.find(agent => agent.key === 'album-manager')
        ?.permissions,
    ).toContain('files:read');
    expect(mockedApiClient.setAgentEnabled).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => {
      consent.resolve('media-retrieval-consent-v1');
      await expect(authorization).rejects.toThrow('重新查看范围后确认');
    });
    expect(mockedApiClient.setAgentEnabled).not.toHaveBeenCalled();
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('logout invalidates pending album consent before the server logout completes', async () => {
    const consent = deferred<'media-retrieval-consent-v1'>();
    const logout = deferred<{ ok: boolean }>();
    mockedApiClient.bootstrap.mockResolvedValue(authorizationBootstrap());
    mockedAlbumConsent.mockReturnValueOnce(consent.promise);
    mockedApiClient.logout.mockReturnValueOnce(logout.promise);
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    let authorization!: Promise<unknown>;
    ReactTestRenderer.act(() => {
      authorization = currentSession!
        .setAgentEnabled(
          'album-manager',
          true,
          ['album:read'],
          undefined,
          'product-version-album-manager',
        )
        .catch(cause => cause);
    });
    const isCurrent = mockedAlbumConsent.mock.calls[0][2];
    expect(isCurrent()).toBe(true);
    let signOut!: Promise<void>;
    ReactTestRenderer.act(() => {
      signOut = currentSession!.signOut();
    });
    expect(currentSession?.token).toBe('saved-token');
    expect(mockedTokenStore.clear).not.toHaveBeenCalled();
    expect(isCurrent()).toBe(false);
    let result: unknown;
    await ReactTestRenderer.act(async () => {
      consent.resolve('media-retrieval-consent-v1');
      result = await authorization;
    });
    expect(result).toEqual(
      expect.objectContaining({
        message: expect.stringContaining('账号状态已变化'),
      }),
    );
    expect(mockedApiClient.setAgentEnabled).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => {
      logout.resolve({ ok: true });
      await signOut;
    });
    expect(currentSession?.token).toBe('');
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('a late authorization PATCH cannot refresh or overwrite the next account', async () => {
    const initial = authorizationBootstrap();
    const oldGrant = accessGrant(initial.agents.registered[1]);
    const patch = deferred<OwnedAgentDTO>();
    mockedApiClient.bootstrap.mockResolvedValue(initial);
    mockedApiClient.setAgentEnabled.mockReturnValueOnce(patch.promise);
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    let authorization!: Promise<unknown>;
    ReactTestRenderer.act(() => {
      authorization = currentSession!
        .setAgentEnabled(
          'site-builder',
          true,
          ['station:read'],
          undefined,
          'product-version-site-builder',
        )
        .catch(cause => cause);
    });
    expect(mockedApiClient.setAgentEnabled).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => {
      await currentSession!.signOut();
    });
    const nextGrant = {
      ...oldGrant,
      name: '下一账号的建站助手',
      grantedScopes: [],
    };
    const next = {
      ...initial,
      user: { ...initial.user, id: 'user-2', displayName: 'Next User' },
      profile: { ...initial.profile, userId: 'user-2', nickname: 'Next User' },
      agents: { ...initial.agents, owned: [nextGrant] },
    };
    mockedApiClient.bootstrap.mockResolvedValue(next);
    await ReactTestRenderer.act(async () => {
      await currentSession!.signIn('next@example.com', 'password');
    });
    const bootstrapCount = mockedApiClient.bootstrap.mock.calls.length;
    let result: unknown;
    await ReactTestRenderer.act(async () => {
      patch.resolve(oldGrant);
      result = await authorization;
    });
    expect(result).toEqual(
      expect.objectContaining({
        message: expect.stringContaining('账号状态已变化'),
      }),
    );
    expect(mockedApiClient.bootstrap).toHaveBeenCalledTimes(bootstrapCount);
    expect(currentSession?.token).toBe('new-token');
    expect(currentSession?.user?.id).toBe('user-2');
    expect(currentSession?.ownedAgents).toEqual([nextGrant]);
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('session retry preserves storage failures and can recover without clearing credentials', async () => {
    const storageError = new Error(
      "Internal error when a required entitlement isn't present.",
    );
    mockedTokenStore.read.mockRejectedValueOnce(storageError);
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    expect(currentSession?.restoreStatus).toBe('networkError');
    expect(currentSession?.errorMessage).toBe(storageError.message);

    let rejectRead!: (error: Error) => void;
    const pendingRead = new Promise<string>((_resolve, reject) => {
      rejectRead = reject;
    });
    mockedTokenStore.read.mockReturnValueOnce(pendingRead);
    let retry!: Promise<void | Error>;
    ReactTestRenderer.act(() => {
      retry = currentSession!.retryRestoreSession().catch(error => error);
    });
    expect(currentSession?.isBusy).toBe(true);
    expect(mockedApiClient.bootstrap).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => {
      rejectRead(storageError);
      expect(await retry).toBeUndefined();
    });
    expect(currentSession?.restoreStatus).toBe('networkError');
    expect(currentSession?.errorMessage).toBe(storageError.message);
    expect(currentSession?.isBusy).toBe(false);
    expect(mockedApiClient.bootstrap).not.toHaveBeenCalled();
    expect(mockedTokenStore.clear).not.toHaveBeenCalled();
    expect(mockedTokenStore.save).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => {
      await currentSession!.retryRestoreSession();
    });
    expect(mockedApiClient.bootstrap).toHaveBeenCalledTimes(1);
    expect(mockedApiClient.bootstrap).toHaveBeenCalledWith('saved-token');
    expect(currentSession?.token).toBe('saved-token');
    expect(currentSession?.restoreStatus).toBe('authenticated');
    expect(currentSession?.errorMessage).toBeNull();
    expect(currentSession?.isBusy).toBe(false);
    expect(mockedTokenStore.clear).not.toHaveBeenCalled();
    expect(mockedTokenStore.save).not.toHaveBeenCalled();
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('registration keeps the issued session when bootstrap fails and can retry', async () => {
    mockedTokenStore.read.mockResolvedValue('');
    mockedApiClient.bootstrap
      .mockRejectedValueOnce(new Error('网络中断'))
      .mockResolvedValue(bootstrap);
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });

    await ReactTestRenderer.act(async () => {
      await expect(
        currentSession!.signUp(
          'email',
          'tester@example.com',
          'Password1',
          'Tester',
        ),
      ).rejects.toThrow('网络中断');
    });

    expect(mockedTokenStore.save).toHaveBeenCalledWith('registered-token');
    expect(currentSession?.restoreStatus).toBe('networkError');
    expect(currentSession?.errorMessage).toContain('账号已创建');

    mockedTokenStore.read.mockResolvedValue('registered-token');
    await ReactTestRenderer.act(async () => {
      await currentSession!.retryRestoreSession();
    });

    expect(mockedApiClient.register).toHaveBeenCalledTimes(1);
    expect(mockedApiClient.bootstrap).toHaveBeenLastCalledWith(
      'registered-token',
    );
    expect(currentSession?.restoreStatus).toBe('authenticated');

    await ReactTestRenderer.act(() => {
      renderer?.unmount();
    });
  });

  test('relationship refresh loads pages beyond the bootstrap limit', async () => {
    const friendAt = (index: number) => ({
      user: { id: `friend-${index}`, displayName: `Friend ${index}`, aiId: '' },
      profile: { ...bootstrap.profile, userId: `friend-${index}` },
      relationType: 'friend',
      cursor: {
        createdAt: '2026-09-29T06:00:00.000000Z',
        relationId: `00000000-0000-4000-8000-${String(index).padStart(
          12,
          '0',
        )}`,
      },
    });
    mockedApiClient.relationships.mockImplementation(
      async (type, _token, page) => {
        if (type !== 'friends') return [];
        return page?.before
          ? [friendAt(101)]
          : Array.from({ length: 100 }, (_, index) => friendAt(index + 1));
      },
    );
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.refreshRelationships();
    });

    expect(currentSession?.relationships.friends).toHaveLength(101);
    expect(mockedApiClient.relationships).toHaveBeenCalledWith(
      'friends',
      'saved-token',
      { limit: 100, before: undefined },
    );
    expect(mockedApiClient.relationships).toHaveBeenLastCalledWith(
      'friends',
      'saved-token',
      { limit: 100, before: friendAt(100).cursor },
    );

    await ReactTestRenderer.act(() => {
      renderer?.unmount();
    });
  });

  test('relationship realtime events refresh the relation state', async () => {
    mockedApiClient.relationships.mockImplementation(async type =>
      type === 'followers'
        ? [
            {
              user: { id: 'new-follower', displayName: 'New', aiId: '' },
              profile: bootstrap.profile,
              relationType: 'follow',
            },
          ]
        : [],
    );
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    await ReactTestRenderer.act(async () => {
      MockWebSocket.instances[0].emit({ type: 'relationships.changed' });
      await flushEffects();
    });

    expect(currentSession?.relationships.followers).toHaveLength(1);
    expect(currentSession?.relationships.followers[0].user.id).toBe(
      'new-follower',
    );

    await ReactTestRenderer.act(() => {
      renderer?.unmount();
    });
  });

  test('authenticated sessions do not start a periodic sync timer', async () => {
    const setIntervalSpy = jest.spyOn(globalThis, 'setInterval');
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });

    expect(setIntervalSpy).not.toHaveBeenCalled();
    expect(mockedApiClient.sync).not.toHaveBeenCalled();

    await ReactTestRenderer.act(() => {
      renderer?.unmount();
    });
  });

  test('sync 401 clears the stored token once and stops later sync work', async () => {
    mockedApiClient.sync.mockRejectedValueOnce(
      Object.assign(new Error('登录状态已失效。'), { status: 401 }),
    );
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });

    expect(MockWebSocket.instances).toHaveLength(1);

    await ReactTestRenderer.act(async () => {
      MockWebSocket.instances[0].emitReady();
      await flushEffects();
    });

    expect(mockedApiClient.sync).toHaveBeenCalledTimes(1);
    expect(mockedTokenStore.clear).toHaveBeenCalledTimes(1);
    expect(mockedAvatar3dAttemptStore.clear).toHaveBeenCalledTimes(1);
    expect(MockWebSocket.instances[0].close).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => {
      MockWebSocket.instances[0].emitReady();
      await flushEffects();
    });

    expect(mockedApiClient.sync).toHaveBeenCalledTimes(1);
    expect(mockedTokenStore.clear).toHaveBeenCalledTimes(1);
    expect(mockedAvatar3dAttemptStore.clear).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(() => {
      renderer?.unmount();
    });
  });

  test('logout clears local credentials even when server logout fails', async () => {
    mockedApiClient.logout.mockRejectedValueOnce(new Error('offline'));
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });

    await ReactTestRenderer.act(async () => {
      await currentSession?.signOut();
      await flushEffects();
    });

    expect(mockedApiClient.logout).toHaveBeenCalledWith('saved-token');
    expect(mockedTokenStore.clear).toHaveBeenCalledTimes(1);
    expect(mockedAvatar3dAttemptStore.clear).toHaveBeenCalledTimes(1);
    expect(currentSession?.token).toBe('');

    await ReactTestRenderer.act(() => {
      renderer?.unmount();
    });
  });

  test('account deletion verifies the password and clears all local state', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });

    await ReactTestRenderer.act(async () => {
      await currentSession?.deleteAccount('correct-password');
      await flushEffects();
    });

    expect(mockedApiClient.deleteAccount).toHaveBeenCalledWith(
      'saved-token',
      'correct-password',
    );
    expect(mockedTokenStore.clear).toHaveBeenCalledTimes(1);
    expect(mockedAvatar3dAttemptStore.clear).toHaveBeenCalledTimes(1);
    expect(currentSession?.token).toBe('');
    expect(currentSession?.user).toBeNull();
    expect(currentSession?.accountDeletionStatus).toBe('idle');

    await ReactTestRenderer.act(() => {
      renderer?.unmount();
    });
  });

  describe('account deletion receipt recovery', () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    let fetchRequest: jest.SpyInstance<
      ReturnType<typeof fetch>,
      Parameters<typeof fetch>
    >;

    beforeEach(async () => {
      fetchRequest = jest.spyOn(globalThis, 'fetch');
      mockedApiClient.deleteAccount.mockImplementation(appApi.deleteAccount);
      mockedApiClient.accountSession.mockImplementation(authApi.accountSession);
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<AccountDeletionHarness />);
        await flushEffects();
      });
    });

    afterEach(async () => {
      await ReactTestRenderer.act(() => renderer.unmount());
    });

    const submit = async () => {
      await ReactTestRenderer.act(async () => {
        await currentSession!.deleteAccount('correct-password');
      });
    };
    const meResponse = (user: BootstrapDTO['user']) =>
      new Response(JSON.stringify({ data: { user } }));
    const revokedResponse = () =>
      new Response(JSON.stringify({ error: { message: 'Invalid session' } }), {
        status: 401,
      });
    const alertText = () =>
      renderer.root
        .findAllByType(Text)
        .filter(item => item.props.accessibilityRole === 'alert')
        .map(item => item.props.children);

    test('a disconnect before submission preserves an active account and permits reconfirmation', async () => {
      fetchRequest
        .mockRejectedValueOnce(new Error('Offline before sending'))
        .mockRejectedValueOnce(new Error('Still offline'))
        .mockResolvedValueOnce(meResponse(bootstrap.user));

      await submit();
      expect(currentSession?.accountDeletionStatus).toBe('pending');
      expect(currentSession?.token).toBe('saved-token');
      expect(mockedTokenStore.clear).not.toHaveBeenCalled();
      expect(alertText()).toContain('注销结果待确认');
      expect(renderer.root.findAllByType(TextInput)).toHaveLength(0);

      await ReactTestRenderer.act(async () => {
        const retry = renderer.root
          .findAllByProps({ accessibilityLabel: '复核登录状态' })
          .find(item => typeof item.props.onPress === 'function');
        expect(retry?.props.disabled).toBe(false);
        await retry?.props.onPress();
      });
      expect(currentSession?.accountDeletionStatus).toBe('session-active');
      expect(currentSession?.user?.id).toBe(bootstrap.user.id);
      expect(alertText()).toContain(
        '原账号的登录状态仍有效。如需注销，请重新输入密码并确认。',
      );
      expect(renderer.root.findByType(TextInput).props.value).toBe('');
      expect(
        fetchRequest.mock.calls.map(([url, init]) => [
          new URL(String(url)).pathname,
          init?.method,
          (init?.headers as Record<string, string>).Authorization,
        ]),
      ).toEqual([
        ['/api/account', 'DELETE', 'Bearer saved-token'],
        ['/api/me', 'GET', 'Bearer saved-token'],
        ['/api/me', 'GET', 'Bearer saved-token'],
      ]);
    });

    test('after the server commits but loses its receipt, login shows an unconfirmed result', async () => {
      let serverAccountExists = true;
      fetchRequest
        .mockImplementationOnce(async () => {
          serverAccountExists = false;
          return {
            status: 200,
            text: async () => {
              throw new Error('Receipt connection closed');
            },
          } as unknown as Response;
        })
        .mockImplementationOnce(async () =>
          serverAccountExists ? meResponse(bootstrap.user) : revokedResponse(),
        );
      let confirmed = true;
      await ReactTestRenderer.act(async () => {
        confirmed = await currentSession!.deleteAccount('correct-password');
      });

      expect(confirmed).toBe(false);
      expect(serverAccountExists).toBe(false);
      expect(currentSession?.accountDeletionStatus).toBe('session-expired');
      expect(currentSession?.token).toBe('');
      expect(currentSession?.user).toBeNull();
      expect(mockedTokenStore.clear).toHaveBeenCalledTimes(1);
      expect(alertText()).toContain(
        '注销结果待确认。原账号的登录状态已失效，请重新登录。',
      );
    });

    test('a revoked session alone cannot confirm that the server deleted the account', async () => {
      fetchRequest
        .mockResolvedValueOnce(revokedResponse())
        .mockResolvedValueOnce(revokedResponse());
      let confirmed = true;
      await ReactTestRenderer.act(async () => {
        confirmed = await currentSession!.deleteAccount('correct-password');
      });

      expect(confirmed).toBe(false);
      expect(currentSession?.accountDeletionStatus).toBe('session-expired');
      expect(currentSession?.token).toBe('');
      expect(mockedTokenStore.clear).toHaveBeenCalledTimes(1);
    });

    test('a cold start after an interrupted review does not restore a revoked credential', async () => {
      fetchRequest
        .mockRejectedValueOnce(new Error('Receipt connection closed'))
        .mockRejectedValueOnce(new Error('Still offline'));
      await submit();
      expect(currentSession?.accountDeletionStatus).toBe('pending');
      expect(mockedTokenStore.clear).not.toHaveBeenCalled();

      await ReactTestRenderer.act(() => renderer.unmount());
      mockedApiClient.bootstrap.mockRejectedValueOnce({ status: 401 });
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<AccountDeletionHarness />);
        await flushEffects();
      });

      expect(mockedApiClient.bootstrap).toHaveBeenLastCalledWith('saved-token');
      expect(currentSession?.restoreStatus).toBe('signedOut');
      expect(currentSession?.token).toBe('');
      expect(currentSession?.user).toBeNull();
      expect(mockedTokenStore.clear).toHaveBeenCalledTimes(1);
    });

    test('a rejected password keeps the explicit error and skips the session check', async () => {
      fetchRequest.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'INVALID_ACCOUNT_PASSWORD',
              message: 'Invalid password.',
            },
          }),
          { status: 403 },
        ),
      );
      await ReactTestRenderer.act(async () => {
        await expect(
          currentSession!.deleteAccount('wrong-password'),
        ).rejects.toThrow('Invalid password.');
      });
      expect(currentSession?.accountDeletionStatus).toBe('idle');
      expect(currentSession?.token).toBe('saved-token');
      expect(mockedApiClient.accountSession).not.toHaveBeenCalled();
      expect(mockedTokenStore.clear).not.toHaveBeenCalled();
    });

    test('a delayed check for the first account cannot change another signed-in account', async () => {
      const delayedCheck = deferred<Response>();
      const otherUser = {
        ...bootstrap.user,
        id: 'user-2',
        displayName: 'Other',
      };
      fetchRequest
        .mockRejectedValueOnce(new Error('Connection closed'))
        .mockReturnValueOnce(delayedCheck.promise);
      mockedApiClient.login.mockResolvedValueOnce({
        user: otherUser,
        session: {
          token: 'other-token',
          expiresAt: '2026-12-01T00:00:00.000Z',
        },
      });
      mockedApiClient.bootstrap.mockResolvedValueOnce({
        ...bootstrap,
        user: otherUser,
      });
      let firstDeletion!: Promise<boolean>;
      await ReactTestRenderer.act(async () => {
        firstDeletion = currentSession!.deleteAccount('correct-password');
        await flushEffects();
      });
      expect(mockedApiClient.accountSession).toHaveBeenCalledWith(
        'saved-token',
      );

      await ReactTestRenderer.act(async () => {
        await currentSession!.signOut();
        await currentSession!.signIn('other@example.com', 'other-password');
        delayedCheck.resolve(revokedResponse());
        await expect(firstDeletion).resolves.toBe(false);
      });

      expect(currentSession?.token).toBe('other-token');
      expect(currentSession?.user?.id).toBe(otherUser.id);
      expect(currentSession?.accountDeletionStatus).toBe('idle');
      expect(mockedTokenStore.clear).toHaveBeenCalledTimes(1);
    });
  });

  test('a bootstrap response arriving after logout cannot restore old account data', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });

    let finishBootstrap!: (value: BootstrapDTO) => void;
    mockedApiClient.bootstrap.mockReturnValueOnce(
      new Promise(resolve => {
        finishBootstrap = resolve;
      }),
    );
    const pendingRefresh = currentSession!.refreshBootstrap();

    await ReactTestRenderer.act(async () => {
      await currentSession!.signOut();
      finishBootstrap({ ...bootstrap, contracts: { aiTasks: 1 } });
      await pendingRefresh;
    });

    expect(currentSession?.token).toBe('');
    expect(currentSession?.user).toBeNull();
    expect(currentSession?.profile.nickname).toBe('未登录');
    expect(() => assertAIContract('saved-token')).toThrow();
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('a persisted profile succeeds without another bootstrap request', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    const savedProfile = {
      ...bootstrap.profile,
      nickname: '新名字',
      headline: '独立设计师',
      publicLocation: '杭州',
    };
    mockedApiClient.updateProfile.mockResolvedValueOnce(savedProfile);
    mockedApiClient.bootstrap.mockRejectedValue(
      new Error('unrelated refresh unavailable'),
    );

    await ReactTestRenderer.act(async () => {
      await expect(
        currentSession!.updateProfile(savedProfile),
      ).resolves.toEqual(savedProfile);
    });

    expect(mockedApiClient.bootstrap).toHaveBeenCalledTimes(1);
    expect(currentSession?.profile).toEqual(savedProfile);
    expect(currentSession?.user?.displayName).toBe('新名字');
    expect(currentSession?.errorMessage).toBeNull();
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  const uiOperations = [
    'confirmUIPreferences',
    'resetUIPreferences',
    'undoUIPreferences',
  ] as const;
  const performUIOperation = (operation: (typeof uiOperations)[number]) =>
    operation === 'confirmUIPreferences'
      ? currentSession!.confirmUIPreferences('preview-1', 0)
      : currentSession![operation](0);

  test.each(uiOperations)(
    '%s survives a bootstrap response requested before the preference save',
    async operation => {
      let renderer: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<SessionHarness />);
        await flushEffects();
      });
      const pendingBootstrap = deferred<BootstrapDTO>();
      mockedApiClient.bootstrap.mockReturnValueOnce(pendingBootstrap.promise);
      let refreshing!: Promise<void>;
      ReactTestRenderer.act(() => {
        refreshing = currentSession!.refreshBootstrap();
      });
      const saved = { ...defaultUIPreferences(), revision: 1, fontScale: 1.2 };
      (mockedApiClient[operation] as jest.Mock).mockResolvedValueOnce({
        preferences: saved,
      });
      await ReactTestRenderer.act(async () => {
        await performUIOperation(operation);
      });
      expect(currentSession!.uiPreferences).toEqual(saved);
      await ReactTestRenderer.act(async () => {
        pendingBootstrap.resolve({ ...bootstrap, unreadNoticeCount: 4 });
        await refreshing;
      });
      expect(currentSession!.uiPreferences).toEqual(saved);
      expect(currentSession!.profile.stationConfig.uiPreferences).toEqual(
        saved,
      );
      expect(currentSession!.unreadNoticeCount).toBe(4);
      await ReactTestRenderer.act(() => renderer!.unmount());
    },
  );

  test.each(uiOperations)(
    '%s cannot overwrite a newer preference revision received by bootstrap',
    async operation => {
      let renderer: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<SessionHarness />);
        await flushEffects();
      });
      const pendingOperation = deferred<{
        preferences: ReturnType<typeof defaultUIPreferences>;
      }>();
      (mockedApiClient[operation] as jest.Mock).mockReturnValueOnce(
        pendingOperation.promise,
      );
      let applying!: Promise<unknown>;
      ReactTestRenderer.act(() => {
        applying = performUIOperation(operation);
      });
      const newer = { ...defaultUIPreferences(), revision: 2, fontScale: 1.15 };
      mockedApiClient.bootstrap.mockResolvedValueOnce({
        ...bootstrap,
        profile: {
          ...bootstrap.profile,
          stationConfig: { uiPreferences: newer },
        },
      });
      await ReactTestRenderer.act(async () => {
        await currentSession!.refreshBootstrap();
        pendingOperation.resolve({
          preferences: {
            ...defaultUIPreferences(),
            revision: 1,
            fontScale: 1.2,
          },
        });
        await applying;
      });
      expect(currentSession!.uiPreferences).toEqual(newer);
      expect(currentSession!.profile.stationConfig.uiPreferences).toEqual(
        newer,
      );
      await ReactTestRenderer.act(() => renderer!.unmount());
    },
  );

  test.each(['profile', 'appearance'] as const)(
    'a delayed %s save preserves a newer confirmed interface preference',
    async operation => {
      let renderer: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<SessionHarness />);
        await flushEffects();
      });
      const pendingSave = deferred<ProfileDTO>();
      let saving: Promise<unknown> | undefined;
      ReactTestRenderer.act(() => {
        if (operation === 'profile') {
          mockedApiClient.updateProfile.mockReturnValueOnce(
            pendingSave.promise,
          );
          saving = currentSession!.updateProfile({
            ...bootstrap.profile,
            nickname: '已保存的名字',
          });
        } else {
          mockedApiClient.updateStationConfig.mockReturnValueOnce(
            pendingSave.promise,
          );
          currentSession!.setAppearance('dark');
        }
      });
      const saved = { ...defaultUIPreferences(), revision: 1, fontScale: 1.2 };
      mockedApiClient.confirmUIPreferences.mockResolvedValueOnce({
        status: 'confirmed',
        previewId: 'preview-1',
        preferences: saved,
      });
      await ReactTestRenderer.act(async () => {
        await currentSession!.confirmUIPreferences('preview-1', 0);
        pendingSave.resolve({
          ...bootstrap.profile,
          nickname: '已保存的名字',
          stationConfig: {
            appearance: 'dark',
            uiPreferences: defaultUIPreferences(),
          },
        });
        await saving;
        await flushEffects();
      });
      expect(currentSession!.uiPreferences).toEqual(saved);
      expect(currentSession!.profile.stationConfig.uiPreferences).toEqual(
        saved,
      );
      if (operation === 'profile')
        expect(currentSession!.profile.nickname).toBe('已保存的名字');
      else
        expect(currentSession!.profile.stationConfig.appearance).toBe('dark');
      await ReactTestRenderer.act(() => renderer!.unmount());
    },
  );

  test.each(uiOperations)(
    '%s receipts from a previous login cannot alter the next account',
    async operation => {
      let renderer: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<SessionHarness />);
        await flushEffects();
      });
      const pendingOperation = deferred<{
        preferences: ReturnType<typeof defaultUIPreferences>;
      }>();
      (mockedApiClient[operation] as jest.Mock).mockReturnValueOnce(
        pendingOperation.promise,
      );
      const applying = performUIOperation(operation);
      // Attach the rejection handler before switching accounts.
      const rejected = applying.then(
        () => null,
        (error: unknown) => error,
      );
      await ReactTestRenderer.act(async () => {
        await currentSession!.signOut();
      });
      const nextPreferences = {
        ...defaultUIPreferences(),
        revision: 0,
        fontScale: 1.1,
      };
      const nextBootstrap = {
        ...bootstrap,
        user: { ...bootstrap.user, id: 'user-2' },
        profile: {
          ...bootstrap.profile,
          userId: 'user-2',
          stationConfig: { uiPreferences: nextPreferences },
        },
      };
      mockedApiClient.bootstrap.mockResolvedValueOnce(nextBootstrap);
      await ReactTestRenderer.act(async () => {
        await currentSession!.signIn('next@example.com', 'test-password');
      });
      await ReactTestRenderer.act(async () => {
        pendingOperation.resolve({
          preferences: {
            ...defaultUIPreferences(),
            revision: 10,
            fontScale: 1.15,
          },
        });
        expect(await rejected).toEqual(new Error('登录状态已变更，请重新操作'));
      });
      expect(currentSession!.user!.id).toBe('user-2');
      expect(currentSession!.uiPreferences).toEqual(nextPreferences);
      expect(currentSession!.profile.stationConfig.uiPreferences).toEqual(
        nextPreferences,
      );
      await ReactTestRenderer.act(() => renderer!.unmount());
    },
  );

  test('a remounted session restores server-confirmed preferences from bootstrap', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    const saved = { ...defaultUIPreferences(), revision: 1, fontScale: 1.2 };
    mockedApiClient.confirmUIPreferences.mockResolvedValueOnce({
      status: 'confirmed',
      previewId: 'preview-1',
      preferences: saved,
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.confirmUIPreferences('preview-1', 0);
      renderer!.unmount();
    });
    mockedApiClient.bootstrap.mockResolvedValueOnce({
      ...bootstrap,
      profile: {
        ...bootstrap.profile,
        stationConfig: { uiPreferences: saved },
      },
    });
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    expect(currentSession!.uiPreferences).toEqual(saved);
    expect(currentSession!.profile.stationConfig.uiPreferences).toEqual(saved);
    await ReactTestRenderer.act(() => renderer!.unmount());
  });

  test('a newer bootstrap UI revision still applies when a profile save invalidates its identity snapshot', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    const pendingBootstrap = deferred<BootstrapDTO>();
    mockedApiClient.bootstrap.mockReturnValueOnce(pendingBootstrap.promise);
    const refreshing = currentSession!.refreshBootstrap();
    const savedProfile = { ...bootstrap.profile, nickname: '刚保存的新名字' };
    mockedApiClient.updateProfile.mockResolvedValueOnce(savedProfile);
    await ReactTestRenderer.act(async () => {
      await currentSession!.updateProfile(savedProfile);
    });
    const newer = { ...defaultUIPreferences(), revision: 2, fontScale: 1.15 };
    await ReactTestRenderer.act(async () => {
      pendingBootstrap.resolve({
        ...bootstrap,
        profile: {
          ...bootstrap.profile,
          stationConfig: { uiPreferences: newer },
        },
      });
      await refreshing;
    });
    expect(currentSession!.profile.nickname).toBe('刚保存的新名字');
    expect(currentSession!.uiPreferences).toEqual(newer);
    expect(currentSession!.profile.stationConfig.uiPreferences).toEqual(newer);
    await ReactTestRenderer.act(() => renderer!.unmount());
  });

  test('bootstrap and incremental sync started before a profile save keep its result and still update other data', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    let finishBootstrap!: (value: BootstrapDTO) => void;
    let finishSync!: (value: AppSyncDTO) => void;
    mockedApiClient.bootstrap.mockReturnValueOnce(
      new Promise(resolve => {
        finishBootstrap = resolve;
      }),
    );
    mockedApiClient.sync.mockReturnValueOnce(
      new Promise(resolve => {
        finishSync = resolve;
      }),
    );
    const pendingRefresh = currentSession!.refreshBootstrap();
    const pendingSync = currentSession!.incrementalSync();
    const savedProfile = {
      ...bootstrap.profile,
      nickname: '已保存',
      headline: '摄影师',
      experienceYears: 0,
    };
    mockedApiClient.updateProfile.mockResolvedValueOnce(savedProfile);
    await ReactTestRenderer.act(async () => {
      await currentSession!.updateProfile(savedProfile);
    });
    await ReactTestRenderer.act(async () => {
      finishBootstrap({
        ...bootstrap,
        unreadNoticeCount: 2,
        user: { ...bootstrap.user, presenceMode: 'hidden' },
      });
      await pendingRefresh;
    });
    expect(currentSession?.profile).toEqual(savedProfile);
    expect(currentSession?.user?.displayName).toBe('已保存');
    expect(currentSession?.user?.presenceMode).toBe('hidden');
    expect(currentSession?.unreadNoticeCount).toBe(2);

    await ReactTestRenderer.act(async () => {
      finishSync({
        threads: [],
        messagesByThread: {},
        notices: [],
        unreadNoticeCount: 3,
        products: [],
        entitlements: [],
        catalogRevision: 'catalog-empty',
        catalogStatus: 'ready',
        serverTime: '2026-09-16T06:00:00.000Z',
      });
      await pendingSync;
    });
    expect(currentSession?.profile).toEqual(savedProfile);
    expect(currentSession?.user?.displayName).toBe('已保存');
    expect(currentSession?.unreadNoticeCount).toBe(3);

    const newerProfile = { ...savedProfile, headline: '其他设备更新的身份' };
    mockedApiClient.bootstrap.mockResolvedValueOnce({
      ...bootstrap,
      profile: newerProfile,
      user: { ...bootstrap.user, displayName: newerProfile.nickname },
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.refreshBootstrap();
    });
    expect(currentSession?.profile.headline).toBe('其他设备更新的身份');
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('a delayed appearance save updates only station config after identity is saved', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    let finishConfig!: (value: ProfileDTO) => void;
    mockedApiClient.updateStationConfig.mockReturnValueOnce(
      new Promise(resolve => {
        finishConfig = resolve;
      }),
    );
    await ReactTestRenderer.act(async () => {
      currentSession!.setAppearance('dark');
    });
    const savedProfile = { ...bootstrap.profile, headline: '独立设计师' };
    mockedApiClient.updateProfile.mockResolvedValueOnce(savedProfile);
    await ReactTestRenderer.act(async () => {
      await currentSession!.updateProfile(savedProfile);
    });
    await ReactTestRenderer.act(async () => {
      finishConfig({
        ...bootstrap.profile,
        stationConfig: { appearance: 'dark' },
      });
      await flushEffects();
    });
    expect(currentSession?.profile.headline).toBe('独立设计师');
    expect(currentSession?.profile.stationConfig.appearance).toBe('dark');
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('a profile save from the old login cannot alter the next account or its bootstrap revision', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    let finishSave!: (value: ProfileDTO) => void;
    mockedApiClient.updateProfile.mockReturnValueOnce(
      new Promise(resolve => {
        finishSave = resolve;
      }),
    );
    const pendingSave = currentSession!.updateProfile({
      ...bootstrap.profile,
      headline: 'Previous identity',
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.signOut();
    });
    const nextBootstrap = {
      ...bootstrap,
      user: { ...bootstrap.user, id: 'user-2', displayName: 'Next User' },
      profile: {
        ...bootstrap.profile,
        userId: 'user-2',
        nickname: 'Next User',
      },
    };
    mockedApiClient.bootstrap.mockResolvedValueOnce(nextBootstrap);
    await ReactTestRenderer.act(async () => {
      await currentSession!.signIn('next@example.com', 'password');
    });
    let finishNextBootstrap!: (value: BootstrapDTO) => void;
    mockedApiClient.bootstrap.mockReturnValueOnce(
      new Promise(resolve => {
        finishNextBootstrap = resolve;
      }),
    );
    const pendingRefresh = currentSession!.refreshBootstrap();
    await ReactTestRenderer.act(async () => {
      finishSave({ ...bootstrap.profile, headline: 'Previous identity' });
      await pendingSave;
      finishNextBootstrap({
        ...nextBootstrap,
        profile: { ...nextBootstrap.profile, headline: 'Next identity' },
      });
      await pendingRefresh;
    });
    expect(currentSession?.user?.id).toBe('user-2');
    expect(currentSession?.user?.displayName).toBe('Next User');
    expect(currentSession?.profile.headline).toBe('Next identity');
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('a new login fetches its own bootstrap while an old refresh is pending', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });

    let finishOldBootstrap!: (value: BootstrapDTO) => void;
    mockedApiClient.bootstrap.mockReturnValueOnce(
      new Promise(resolve => {
        finishOldBootstrap = resolve;
      }),
    );
    const pendingRefresh = currentSession!.refreshBootstrap();
    await ReactTestRenderer.act(async () => {
      await currentSession!.signOut();
    });

    const nextBootstrap = {
      ...bootstrap,
      user: { ...bootstrap.user, id: 'user-2', displayName: 'Next User' },
      profile: {
        ...bootstrap.profile,
        userId: 'user-2',
        nickname: 'Next User',
      },
    };
    mockedApiClient.bootstrap.mockResolvedValueOnce(nextBootstrap);
    let login: Promise<void> | undefined;
    await ReactTestRenderer.act(async () => {
      login = currentSession!.signIn('next@example.com', 'test-password');
      await flushEffects();
    });
    const calledForNewToken = mockedApiClient.bootstrap.mock.calls.some(
      ([requestedToken]) => requestedToken === 'new-token',
    );
    await ReactTestRenderer.act(async () => {
      finishOldBootstrap(bootstrap);
      await Promise.all([pendingRefresh, login]);
    });

    expect(calledForNewToken).toBe(true);
    expect(currentSession?.token).toBe('new-token');
    expect(currentSession?.user?.id).toBe('user-2');
    expect(currentSession?.profile.nickname).toBe('Next User');
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('station refresh started by the previous account cannot update a new login', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    let finishRefresh!: (value: BootstrapDTO['stationContent']) => void;
    mockedApiClient.stationContent.mockReturnValueOnce(
      new Promise(resolve => {
        finishRefresh = resolve;
      }),
    );
    const pendingRefresh = currentSession!.refreshStationContent();
    await ReactTestRenderer.act(async () => {
      await currentSession!.signOut();
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.signIn('next@example.com', 'test-password');
      finishRefresh({
        ...bootstrap.stationContent,
        diaryEntries: [
          {
            id: 'old-private-diary',
            userId: 'old-user',
            title: 'Private diary',
            body: 'Previous account content',
            mood: '',
            visibility: 'private',
            source: 'manual',
            createdAt: '2026-09-15T00:00:00.000Z',
          },
        ],
      });
      await pendingRefresh;
    });
    expect(currentSession?.stationContent.diaryEntries).toEqual([]);
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('failed credential persistence never publishes bootstrap data as a signed-in session', async () => {
    mockedTokenStore.read.mockResolvedValueOnce('');
    mockedTokenStore.save.mockRejectedValueOnce(
      new Error('keychain unavailable'),
    );
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });
    await ReactTestRenderer.act(async () => {
      await currentSession!.signIn('next@example.com', 'test-password');
    });
    expect(currentSession?.token).toBe('');
    expect(currentSession?.user).toBeNull();
    expect(currentSession?.errorMessage).toBe('keychain unavailable');
    await ReactTestRenderer.act(() => renderer?.unmount());
  });

  test('logout does not report success when the local credential remains', async () => {
    mockedTokenStore.clear.mockRejectedValueOnce(new Error('keychain failed'));
    let renderer: ReactTestRenderer.ReactTestRenderer | null = null;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<SessionHarness />);
      await flushEffects();
    });

    await expect(
      ReactTestRenderer.act(async () => {
        await currentSession?.signOut();
      }),
    ).rejects.toThrow('无法清除本机登录凭证');

    expect(mockedApiClient.logout).toHaveBeenCalledWith('saved-token');
    expect(currentSession?.token).toBe('saved-token');

    await ReactTestRenderer.act(() => {
      renderer?.unmount();
    });
  });
});
