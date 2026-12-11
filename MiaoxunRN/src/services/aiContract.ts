export const aiContractHeaders = { 'X-Miaoxun-AI-Contract': '1' };
export const siteDocumentHeaders = {
  ...aiContractHeaders,
  'X-Miaoxun-Site-Document': '2',
};
export const uiPreferencesHeaders = {
  'X-Miaoxun-UI-Preferences': '1',
};
export const comicRenderHeaders = { 'X-Miaoxun-Comic-Renders': '1' };
export const chatContentHeaders = { 'X-Miaoxun-Chat-Content': '1' };
export const albumChatHeaders = { 'X-Miaoxun-Album-Chat': '1' };
export const albumChangesHeaders = { 'X-Miaoxun-Album-Changes': '1' };

let session: {
  token: string;
  supported: boolean;
  siteDocuments: boolean;
  agentWorkspaces: boolean;
  workspacePlans: boolean;
  uiPreferences: boolean;
  comicRenders: boolean;
  chatContent: boolean;
  albumChat: boolean;
  albumChanges: boolean;
  albumChangeAdmission: boolean;
} | null = null;

// Only the active session's accepted bootstrap may establish this contract.
// It is not persisted, inferred from a build number, or probed by a write.
export function setAIContractSession(
  token: string,
  contracts?: unknown,
  albumChangesEnabled?: boolean,
) {
  session = token
    ? {
        token,
        supported:
          contracts !== null &&
          typeof contracts === 'object' &&
          'aiTasks' in contracts &&
          contracts.aiTasks === 1,
        agentWorkspaces:
          contracts !== null &&
          typeof contracts === 'object' &&
          'agentWorkspaces' in contracts &&
          contracts.agentWorkspaces === 6,
        workspacePlans:
          contracts !== null &&
          typeof contracts === 'object' &&
          'workspacePlans' in contracts &&
          contracts.workspacePlans === 1,
        siteDocuments:
          contracts !== null &&
          typeof contracts === 'object' &&
          'siteDocuments' in contracts &&
          contracts.siteDocuments === 2,
        uiPreferences:
          contracts !== null &&
          typeof contracts === 'object' &&
          'uiPreferences' in contracts &&
          contracts.uiPreferences === 1,
        comicRenders:
          contracts !== null &&
          typeof contracts === 'object' &&
          'comicRenders' in contracts &&
          contracts.comicRenders === 1,
        chatContent:
          contracts !== null &&
          typeof contracts === 'object' &&
          'chatContent' in contracts &&
          contracts.chatContent === 1,
        albumChat:
          contracts !== null &&
          typeof contracts === 'object' &&
          'albumChat' in contracts &&
          contracts.albumChat === 1,
        albumChanges:
          contracts !== null &&
          typeof contracts === 'object' &&
          'albumChanges' in contracts &&
          contracts.albumChanges === 1,
        albumChangeAdmission: albumChangesEnabled === true,
      }
    : null;
}

export function clearAIContractSession() {
  session = null;
}

export function supportsComicRenders(token: string) {
  return Boolean(token && session?.token === token && session.comicRenders);
}

export function supportsChatContent(token: string) {
  return Boolean(token && session?.token === token && session.chatContent);
}
export function assertChatContentContract(token: string) {
  if (!supportsChatContent(token))
    throw new Error('当前服务器尚未支持对话创作，请在服务升级后刷新。');
}

export function assertAlbumChatContract(token: string) {
  assertAgentWorkspaceContract(token);
  if (!session?.albumChat)
    throw new Error('当前服务器尚未支持相册对话，请在服务升级后刷新。');
}

export function supportsAlbumChanges(token: string) {
  return Boolean(token && session?.token === token && session.albumChanges);
}

export function supportsAlbumChangeAdmission(token: string) {
  return supportsAlbumChanges(token) && session?.albumChangeAdmission === true;
}

export function assertComicRenderContract(token: string) {
  if (!supportsComicRenders(token)) {
    throw new Error('当前服务器尚未支持漫画画面任务，请在服务更新后重试。');
  }
}

export function assertAIContract(token: string) {
  if (!token || session?.token !== token || !session.supported) {
    throw new Error(
      '当前服务器不支持此客户端的 AI 功能，请刷新后重试或联系管理员完成升级。',
    );
  }
}

export function supportsSiteDocuments(token: string) {
  return Boolean(
    token &&
      session?.token === token &&
      session.supported &&
      session.siteDocuments,
  );
}

export function assertSiteDocumentContract(token: string) {
  assertAIContract(token);
  if (!supportsSiteDocuments(token)) {
    throw new Error('当前服务器尚未支持结构化页面，请在服务更新后重试。');
  }
}

export const agentWorkspaceHeaders = {
  ...aiContractHeaders,
  'X-Miaoxun-Agent-Workspace': '6',
};
export function supportsAgentWorkspaces(token: string) {
  return Boolean(
    token &&
      session?.token === token &&
      session.supported &&
      session.agentWorkspaces,
  );
}
export function workspacePlanHeaders(token: string): Record<string, string> {
  return supportsAgentWorkspaces(token) && session?.workspacePlans
    ? { 'X-Miaoxun-Workspace-Plan': '1' }
    : {};
}

export function assertAgentWorkspaceContract(token: string) {
  assertAIContract(token);
  if (!supportsAgentWorkspaces(token))
    throw new Error(
      '当前服务器尚未支持此版本的 Agent 协作与任务续作，请在服务更新后重试。',
    );
}

export function supportsUIPreferences(token: string) {
  return Boolean(token && session?.token === token && session.uiPreferences);
}

export function assertUIPreferencesContract(token: string) {
  if (!supportsUIPreferences(token)) {
    throw new Error('当前服务器尚未支持 AI 界面偏好，请在服务更新后重试。');
  }
}
