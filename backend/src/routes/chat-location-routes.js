import { z } from "zod";
import { createChatLocationMap } from "../chat-location-map.js";
import { config } from "../config.js";
import { createRateLimitMiddleware } from "../rate-limit-service.js";
import { locationResolveSchema } from "../schemas.js";

const tileCoordinate = z.string().regex(/^\d{1,6}$/).transform(Number);
const tileParams = z.object({
  z: tileCoordinate.refine(zoom => zoom >= 2 && zoom <= 18),
  x: tileCoordinate,
  y: tileCoordinate,
}).refine(({ z: zoom, x, y }) => x < 2 ** zoom && y < 2 ** zoom);
const placeQuery = locationResolveSchema.extend({ query: z.string().trim().min(1).max(100) }).strict();

function providerLimits(resource, limit) {
  const action = `chat.location.${resource}`;
  const windowMs = 60_000;
  const totalPerMinute = Number.isInteger(limit) && limit > 0 ? limit : 1;
  return [
    createRateLimitMiddleware({ action, limit: Math.max(1, Math.floor(totalPerMinute / 2)), windowMs }),
    createRateLimitMiddleware({ action, limit: totalPerMinute, windowMs, keyGenerator: () => "provider" }),
  ];
}

export function registerChatLocationRoutes(app, {
  authenticate,
  asyncHandler,
  map = createChatLocationMap(),
  limits = config.chatLocationMap,
}) {
  app.get("/api/location/chat-map", authenticate, asyncHandler(async (_req, res) => {
    res.set("Cache-Control", "private, no-store").json({ data: map.availability });
  }));
  app.get(
    "/api/location/chat-map/tiles/:z/:x/:y",
    authenticate,
    ...providerLimits("tiles", limits.tilesPerMinute),
    asyncHandler(async (req, res) => {
      const { bytes, type } = await map.tile(tileParams.parse(req.params));
      res.set({
        "Content-Type": type,
        "Content-Length": String(bytes.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      }).send(bytes);
    }),
  );
  app.post(
    "/api/location/chat-map/places",
    authenticate,
    ...providerLimits("places", limits.searchesPerMinute),
    asyncHandler(async (req, res) => {
      const places = await map.search(placeQuery.parse(req.body));
      res.set("Cache-Control", "private, no-store").json({ data: places });
    }),
  );
}
