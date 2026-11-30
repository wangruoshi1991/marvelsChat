import { ZodError } from "zod";
import { mediaRetrievalUserService } from "../media-retrieval-default-service.js";
import { MediaRetrievalServiceError } from "../media-retrieval-user-service.js";
import {
  mediaRetrievalEventsQuerySchema,
  mediaRetrievalRunParamsSchema,
} from "../schemas.js";

const safeMediaRetrievalHandler = (asyncHandler, handler) =>
  asyncHandler(async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (error) {
      if (error instanceof MediaRetrievalServiceError) throw error;
      if (error instanceof ZodError) {
        throw new MediaRetrievalServiceError("retrieval_request_invalid");
      }
      throw new MediaRetrievalServiceError("retrieval_service_unavailable");
    }
  });

export function registerAgentRunRoutes(app, { authenticate, asyncHandler, service = mediaRetrievalUserService }) {
  app.get(
    "/api/agent-runs/:runId/events",
    authenticate,
    safeMediaRetrievalHandler(asyncHandler, async (req, res) => {
      const { runId } = mediaRetrievalRunParamsSchema.parse(req.params);
      const { afterSequence } = mediaRetrievalEventsQuerySchema.parse(req.query);
      const data = await service.getAgentRunEvents({
        userId: req.user.id,
        agentRunId: runId,
        afterSequence,
      });
      res.json({ data });
    }),
  );
}
