import { publicWorkspaceContext } from "./workspace-discussion-contract.js";

const record = (value) =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));
const text = (value) => typeof value === "string";

function contextReferences(value) {
  if (!Array.isArray(value)) return undefined;
  return value.flatMap((item) => {
    if (!record(item) || !text(item.kind) || !text(item.id)) return [];
    return [
      {
        kind: item.kind,
        id: item.id,
        ...(item.kind === "chat-image" && text(item.messageId) ? { messageId: item.messageId } : {}),
        ...(text(item.version) ? { version: item.version } : {}),
        ...(text(item.title) ? { title: item.title } : {}),
      },
    ];
  });
}

function publicAttachments(value) {
  if (!Array.isArray(value)) return undefined;
  return value.flatMap(item => {
    if (!record(item) || !/^[a-f0-9-]{36}$/i.test(item.id || '') ||
      !['image','audio','file','video','location','contact','task'].includes(item.kind) ||
      !text(item.filename) || !text(item.title) || !Number.isInteger(item.byteSize) ||
      item.byteSize < 0 || item.byteSize > 8388608 || !record(item.data)) return [];
    const data = {};
    const dataKeys = item.kind === 'location' ? ['latitude','longitude','label','address'] :
      item.kind === 'contact' ? ['userId','name','aiId'] : item.kind === 'task' ? ['taskId','taskKind','title','status'] : [];
    for (const key of dataKeys) if (text(item.data[key]) || (['latitude','longitude'].includes(key) && Number.isFinite(item.data[key]))) data[key] = item.data[key];
    const downloadPath = ['image','audio','file','video'].includes(item.kind) ? `/api/chat-attachments/${item.id}/content` : null;
    return [{id:item.id,kind:item.kind,filename:item.filename,title:item.title,
      mimeType:text(item.mimeType) ? item.mimeType : null,byteSize:item.byteSize,
      durationMs:Number.isInteger(item.durationMs) && item.durationMs > 0 ? item.durationMs : null,downloadPath,data}];
  });
}

function mergedForwardCount(value) {
  return record(value) && Array.isArray(value.items) &&
    value.items.length >= 2 && value.items.length <= 20 ? value.items.length : 0;
}

export function publicMergedForwardItems(value) {
  if (!mergedForwardCount(value) || !value.items.every(item =>
    record(item) && text(item.senderName) && text(item.content) &&
      (item.createdAt === null || text(item.createdAt)) && Array.isArray(item.attachments)
  )) return null;
  return value.items.map(item => ({
    senderName: item.senderName,
    content: item.content,
    createdAt: item.createdAt,
    attachments: publicAttachments(item.attachments),
  }));
}

function publicMetadata(value, suppressAttachments = false, isAgent = false) {
  if (!record(value)) return {};
  const metadata = {};
  if (!suppressAttachments && !isAgent && record(value.sticker)) {
    const s = value.sticker;
    if (/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(s.id || "") &&
        ["image/jpeg", "image/png", "image/webp"].includes(s.mimeType) &&
        Number.isInteger(s.byteSize) && s.byteSize > 0 && s.byteSize <= 2097152 &&
        Number.isInteger(s.width) && s.width > 0 && s.width <= 512 &&
        Number.isInteger(s.height) && s.height > 0 && s.height <= 512) {
      metadata.sticker = { id:s.id, mimeType:s.mimeType, byteSize:s.byteSize, width:s.width, height:s.height, downloadPath:`/api/custom-stickers/${s.id}/content` };
    }
  }
  if (!suppressAttachments && !value.mergedForward) {
    const attachments = publicAttachments(value.attachments);
    if (attachments?.length) metadata.attachments = attachments;
  }
  const workspaceContext = publicWorkspaceContext(value.workspaceContext);
  if (workspaceContext) metadata.workspaceContext = workspaceContext;
  if (!suppressAttachments && isAgent && workspaceContext?.nodeId &&
      text(value.workspaceContributionDiscussion?.reply)) {
    metadata.contributionDiscussion = { state: "available" };
  }
  if (text(value.senderUserId)) metadata.senderUserId = value.senderUserId;
  if (suppressAttachments && !isAgent && text(value.groupId) && value.groupModeratedRecall === true)
    metadata.groupModeratedRecall = true;
  if (!suppressAttachments && !isAgent && text(value.groupId) &&
      (value.source === "app" || value.source === "group") &&
      Array.isArray(value.groupMentions) && value.groupMentions.length <= 20) {
    const spans = value.groupMentions.filter(span =>
      record(span) && (span.userId === "all" || /^[a-f0-9-]{36}$/.test(span.userId || "")) &&
      Number.isInteger(span.start) && Number.isInteger(span.end) &&
      span.start >= 0 && span.end > span.start && span.end <= 2000,
    ).map(({ userId, start, end }) => ({ userId, start, end }));
    if (spans.length) {
      metadata.groupMentions = spans;
      if (value.source === "group" && value.mentionedCurrentUser === true)
        metadata.mentionedCurrentUser = true;
    }
  }
  if (!suppressAttachments && !isAgent && value.forwarded === true) metadata.forwarded = true;
  if (metadata.forwarded) {
    const itemCount = mergedForwardCount(value.mergedForward);
    if (itemCount) metadata.mergedForward = { itemCount };
  }
  if (value.butlerContextReset === true) metadata.butlerContextReset = true;
  if (value.agentContextReset === true) metadata.agentContextReset = true;
  if (record(value.agentDispatch) && value.agentDispatch.version === 1 &&
      ["reply", "clarify", "workspace", "content_preview", "album_rename_preview",
        "album_move_photo_preview", "album_append_tags_preview"].includes(value.agentDispatch.kind)) {
    metadata.agentDispatch = { version: 1, kind: value.agentDispatch.kind,
      ...(value.agentDispatch.contextResetReason === "agent_updated" ? { contextResetReason: "agent_updated" } : {}) };
  }
  if (record(value.assistSource) && text(value.assistSource.currentPage)) {
    metadata.assistSource = { currentPage: value.assistSource.currentPage };
  }
  if (record(value.replyTo)) {
    metadata.replyTo = Object.fromEntries(
      ["messageId", "senderName", "content", "recalledAt"]
        .filter((key) => text(value.replyTo[key]))
        .map((key) => [key, value.replyTo[key]]),
    );
    if (value.replyTo.unavailable === true) metadata.replyTo.unavailable = true;
  }
  const references = contextReferences(value.contextRefs);
  if (references) metadata.contextRefs = references;
  if (record(value.butlerClarification)) {
    const clarificationReferences = contextReferences(
      value.butlerClarification.contextRefs,
    );
    const source = value.butlerClarification.source;
    if (clarificationReferences && record(source) && text(source.currentPage)) {
      metadata.butlerClarification = {
        contextRefs: clarificationReferences,
        source: { currentPage: source.currentPage },
      };
    }
  }
  if (!suppressAttachments && isAgent && record(value.contentPreview) && value.contentPreview.version === 1 &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value.contentPreview.id || "")) {
    metadata.contentPreview = { version: 1, id: value.contentPreview.id };
  }
  if (!suppressAttachments && isAgent && !value.forwarded &&
      record(value.albumChangePreview) && value.albumChangePreview.version === 1 &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value.albumChangePreview.id || "")) {
    metadata.albumChangePreview = { version: 1, id: value.albumChangePreview.id };
  }
  if (record(value.agentWorkspace) && text(value.agentWorkspace.id)) {
    metadata.agentWorkspace = { id: value.agentWorkspace.id };
  }
  if (!suppressAttachments && isAgent && record(value.uiPreferencePreview) &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value.uiPreferencePreview.id || "")) {
    metadata.uiPreferencePreview = { id: value.uiPreferencePreview.id };
  }
  if (record(value.agentClarification)) {
    const clarificationReferences = contextReferences(value.agentClarification.contextRefs);
    const source = value.agentClarification.source;
    if (clarificationReferences && record(source) && text(source.currentPage)) {
      metadata.agentClarification = { contextRefs: clarificationReferences, source: { currentPage: source.currentPage },
        ...(text(value.specialistMessage?.agentVersion) ? { agentVersion: value.specialistMessage.agentVersion } : {}) };
    }
  }
  if (
    !suppressAttachments && isAgent &&
    record(value.albumAssistant) &&
    ["pending", "found", "empty", "error"].includes(value.albumAssistant.outcome)
  ) {
    metadata.albumAssistant = { outcome: value.albumAssistant.outcome };
  }
  return metadata;
}

// Repository messages retain operational metadata for workers; only this
// minimal workflow state crosses into app responses and realtime events.
export function publicMessage(message) {
  return {
    id: message.id,
    threadId: message.threadId,
    senderType: message.senderType,
    senderName: message.senderName,
    content: message.content,
    ...(message.unreadSequence !== undefined ? { unreadSequence: message.unreadSequence } : {}),
    ...(message.historyRevision !== undefined ? { historyRevision: message.historyRevision } : {}),
    ...(message.threadPreferencesRevision !== undefined ? { threadPreferencesRevision: message.threadPreferencesRevision } : {}),
    ...(message.timelineCreatedAt ? { timelineCreatedAt: message.timelineCreatedAt } : {}),
    metadata: publicMetadata(message.metadata, Boolean(message.deletedAt || message.recalledAt), message.senderType === "agent"),
    clientMessageId: message.clientMessageId || null,
    deletedAt: message.deletedAt || null,
    recalledAt: message.recalledAt || null,
    createdAt: message.createdAt || null,
  };
}

export function publicMessagesByThread(messagesByThread) {
  return Object.fromEntries(
    Object.entries(messagesByThread).map(([threadId, messages]) => [
      threadId,
      messages.map(publicMessage),
    ]),
  );
}
