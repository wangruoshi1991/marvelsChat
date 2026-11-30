import { createMediaRetrievalResponses } from "../../backend/src/media-retrieval-responses.js";

export const EVALUATION_RESPONSES_MODEL = "gpt-6.2-sol";

export function createEvaluationResponses(options) {
  return createMediaRetrievalResponses({ ...options, model: EVALUATION_RESPONSES_MODEL });
}
