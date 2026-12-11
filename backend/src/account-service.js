import { hashPassword, verifyPassword as verifyStoredPassword } from "./auth.js";
import {
  changeAccountPassword,
  deleteUserAccount,
  findUserCredentialById,
} from "./account-repository.js";
import { HttpError } from "./http-error.js";
import { deletePrivateStorageObject } from "./storage-deletion-service.js";

export const deleteAccountStorageObject = deletePrivateStorageObject;

export function createAccountService({
  getCredential = findUserCredentialById,
  verifyPassword = verifyStoredPassword,
  deleteUser = deleteUserAccount,
  changePassword = changeAccountPassword,
  hashNewPassword = hashPassword,
} = {}) {
  const verifyCredential = async (userId, password) => {
    const credential = await getCredential(userId);
    if (!credential) throw new HttpError(404, "Account not found.");
    if (!await verifyPassword(password, credential.passwordHash)) {
      throw new HttpError(403, "Invalid password.", {
        code: "INVALID_ACCOUNT_PASSWORD",
      });
    }
    return credential.passwordHash;
  };
  const deleteAccount = async ({ userId, password }) => {
    const expectedPasswordHash = await verifyCredential(userId, password);
    return deleteUser({ userId, expectedPasswordHash });
  };

  const updatePassword = async ({ userId, sessionId, currentPassword, newPassword }) => {
    const expectedPasswordHash = await verifyCredential(userId, currentPassword);
    return changePassword({ userId, sessionId, expectedPasswordHash, newPasswordHash: await hashNewPassword(newPassword) });
  };

  return { deleteAccount, updatePassword };
}

export const accountService = createAccountService();
