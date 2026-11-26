import { request } from './http';

export type GroupMessageReceiptAvailability = { version: 1 };

export type GroupMessageReceipt = {
  messageId: string;
  recipientCount: number;
  deliveredCount: number;
  readCount: number;
};

export type GroupReceiptPreference = {
  shareReadReceipts: boolean;
  preferenceRevision: number;
};

type GroupReceiptAck = GroupReceiptPreference & {
  acknowledgedDeliveredMessageIds: string[];
  acknowledgedReadMessageIds: string[];
};

export const groupReceiptBatchSize = 50;
const path = (threadId: string, action: string) =>
  `/api/threads/${encodeURIComponent(
    threadId,
  )}/group-message-receipts/${action}`;
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && Number.isSafeInteger(value);
const isPreference = (
  candidate?: GroupReceiptPreference,
): candidate is GroupReceiptPreference =>
  typeof candidate?.shareReadReceipts === 'boolean' &&
  isCount(candidate.preferenceRevision);

function readPreference(result: GroupReceiptPreference) {
  if (!isPreference(result))
    throw new Error('Invalid group receipt preference.');
  return {
    shareReadReceipts: result.shareReadReceipts,
    preferenceRevision: result.preferenceRevision,
  };
}

export async function loadGroupReceiptPreference(
  threadId: string,
  token: string,
) {
  return readPreference(
    await request<GroupReceiptPreference>(path(threadId, 'preference'), {
      token,
    }),
  );
}

export async function updateGroupReceiptPreference(
  threadId: string,
  shareReadReceipts: boolean,
  baseRevision: number,
  token: string,
) {
  return readPreference(
    await request<GroupReceiptPreference>(path(threadId, 'preference'), {
      method: 'PATCH',
      token,
      body: { shareReadReceipts, baseRevision },
    }),
  );
}

export async function acknowledgeGroupReceipts(
  threadId: string,
  deliveredMessageIds: string[],
  readMessageIds: string[],
  readPreferenceRevision: number | undefined,
  token: string,
): Promise<GroupReceiptAck> {
  const result = await request<GroupReceiptAck>(path(threadId, 'ack'), {
    method: 'POST',
    token,
    body: {
      deliveredMessageIds,
      readMessageIds,
      ...(readPreferenceRevision === undefined
        ? {}
        : { readPreferenceRevision }),
    },
  });
  if (
    !isPreference(result) ||
    !Array.isArray(result.acknowledgedDeliveredMessageIds) ||
    result.acknowledgedDeliveredMessageIds.some(
      id => !deliveredMessageIds.includes(id),
    ) ||
    !Array.isArray(result.acknowledgedReadMessageIds) ||
    result.acknowledgedReadMessageIds.some(id => !readMessageIds.includes(id))
  )
    throw new Error('Invalid group message acknowledgement.');
  return result;
}

export async function loadGroupMessageReceipts(
  threadId: string,
  messageIds: string[],
  token: string,
): Promise<GroupMessageReceipt[]> {
  const result = await request<{ receipts: GroupMessageReceipt[] }>(
    path(threadId, 'status'),
    { method: 'POST', token, body: { messageIds } },
  );
  if (
    !Array.isArray(result?.receipts) ||
    new Set(result.receipts.map(item => item?.messageId)).size !==
      result.receipts.length ||
    result.receipts.some(
      item =>
        !item ||
        !messageIds.includes(item.messageId) ||
        !isCount(item.recipientCount) ||
        !isCount(item.deliveredCount) ||
        !isCount(item.readCount) ||
        item.deliveredCount > item.recipientCount ||
        item.readCount > item.deliveredCount,
    )
  )
    throw new Error('Invalid group message receipt.');
  return result.receipts;
}
