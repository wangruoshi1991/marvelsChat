import { publicMessage } from "./public-message.js";

export function notifyThreadManagement(send, userId, threadId, state) {
  send(userId, { type: "thread.management.changed", threadId, state });
}

export function notifyThreadMessage(send, userId, message) {
  if (message.threadManagementState)
    notifyThreadManagement(send, userId, message.threadId, message.threadManagementState);
  send(userId, { type: "thread.message", threadId: message.threadId, message: publicMessage(message) });
}

export function notifyMessageRevival(send, userId, message) {
  if (message.threadManagementState) notifyThreadMessage(send, userId, message);
}
