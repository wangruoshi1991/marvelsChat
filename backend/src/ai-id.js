import { randomInt } from "node:crypto";

export const aiIdPattern = /^[A-Za-z0-9]{12}$/;
export const friendCodePattern = /^[0-9]{16}$/;
const leadingCharacters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const aiIdCharacters = leadingCharacters + "abcdefghijklmnopqrstuvwxyz0123456789";

export function generateAiId() {
  const first = leadingCharacters[randomInt(leadingCharacters.length)];
  const rest = Array.from({ length: 11 }, () =>
    aiIdCharacters[randomInt(aiIdCharacters.length)]).join("");
  return first + rest;
}

export async function insertUserWithAiId(insertUser) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const aiId = generateAiId();
    // The insert ignores only an AI ID conflict. Other uniqueness errors propagate.
    if (await insertUser(aiId)) return aiId;
  }
  throw new Error("Could not allocate a unique AI ID");
}

export async function createLegacyAiId(connection) {
  const [rows] = await connection.execute("SELECT nextval('users_ai_id_seq') AS value");
  const sequenceValue = Number(rows[0]?.value);
  if (!Number.isInteger(sequenceValue) || sequenceValue < 1 || sequenceValue > 999999) {
    throw new Error("Legacy AI ID sequence is exhausted");
  }
  return String(sequenceValue).padStart(6, "0") + "000000";
}
