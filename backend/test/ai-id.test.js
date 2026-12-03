import assert from "node:assert/strict";
import test from "node:test";

import { aiIdPattern, createLegacyAiId, generateAiId, insertUserWithAiId } from "../src/ai-id.js";
import { parseAiIdFromScanPayload } from "../src/repositories.js";
import { aiIdSchema } from "../src/schemas.js";

test("generates random alphanumeric AI IDs and retains a contact-independent legacy value", async () => {
  const ids = Array.from({ length: 6 }, generateAiId);
  assert.ok(ids.every(value => aiIdPattern.test(value) && /^[A-Za-z]/.test(value)));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(await createLegacyAiId({ execute: async () => [[{ value: "42" }]] }), "000042000000");
});

test("retries only the random ID collision reported by a user insert", async () => {
  const attempts = [];
  const chosen = await insertUserWithAiId(async candidate => {
    attempts.push(candidate);
    return attempts.length === 2;
  });
  assert.equal(chosen, attempts[1]);
  assert.equal(attempts.length, 2);
  await assert.rejects(insertUserWithAiId(async () => false), /allocate a unique AI ID/);
  const differentUniqueError = new Error("email conflict");
  await assert.rejects(
    insertUserWithAiId(async () => { throw differentUniqueError; }),
    error => error === differentUniqueError,
  );
});

test("validates a complete case-sensitive ID in both profile requests and scanner payloads", () => {
  const aiId = "1AbCdE234FgH";
  assert.deepEqual(aiIdSchema.parse({ aiId }), { aiId });
  assert.equal(parseAiIdFromScanPayload(aiId), aiId);
  assert.equal(parseAiIdFromScanPayload(`miaoxun://ai/${aiId}?e=1234567890`), aiId);
  for (const input of [
    `${aiId}Q`,
    `miaoxun://ai/${aiId}Q`,
    `prefix:miaoxun://ai/${aiId}`,
    `miaoxun://ai/${aiId}/suffix`,
    aiId.replace("A", "-"),
  ]) {
    assert.equal(parseAiIdFromScanPayload(input), "");
    assert.equal(aiIdSchema.safeParse({ aiId: input }).success, false);
  }
});
