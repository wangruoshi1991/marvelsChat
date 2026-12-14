import { z } from "zod";
import { HttpError } from "../http-error.js";
import { hashRequestIp } from "../repositories.js";
import {
  listOwnedStationAlbums,
  listOwnedStationAlbumPhotos,
  submitStationAlbum,
  updateStationAlbum,
} from "../station-library-repository.js";
import { deleteOwnedStationAlbum } from "../station-media-deletion-service.js";
import {
  stationAlbumParamsSchema,
  stationAlbumSchema,
  stationAlbumUpdateSchema,
} from "../schemas.js";

const albumListQuery = z.object({
  after: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
}).strict();

export function registerStationAlbumRoutes(app, { authenticate, asyncHandler }) {
  app.get(
    "/api/station/albums",
    authenticate,
    asyncHandler(async (req, res) => {
      const { after, limit } = albumListQuery.parse(req.query);
      const page = await listOwnedStationAlbums({ userId: req.user.id, after, limit });
      res.json({ data: page });
    }),
  );

  app.post(
    "/api/station/albums",
    authenticate,
    asyncHandler(async (req, res) => {
      const body = stationAlbumSchema.parse(req.body);
      const submissionKey = z.string().uuid().optional().parse(req.get("Idempotency-Key"))?.toLowerCase();
      const { album, replayed } = await submitStationAlbum({
        userId: req.user.id,
        ...body,
        submissionKey,
        audit: { ipHash: hashRequestIp(req.ip), userAgent: req.get("user-agent") || "" },
      });
      res.status(replayed ? 200 : 201).json({ data: album });
    }),
  );

  app.get(
    "/api/station/albums/:albumId/photos",
    authenticate,
    asyncHandler(async (req, res) => {
      const album = stationAlbumParamsSchema.safeParse(req.params);
      if (!album.success) throw new HttpError(404, "Album not found");
      const photos = await listOwnedStationAlbumPhotos({
        userId: req.user.id,
        albumId: album.data.albumId.toLowerCase(),
      });
      res.setHeader("Cache-Control", "private, no-store");
      res.json({ data: photos });
    }),
  );

  app.patch(
    "/api/station/albums/:albumId",
    authenticate,
    asyncHandler(async (req, res) => {
      const { albumId } = stationAlbumParamsSchema.parse(req.params);
      const body = stationAlbumUpdateSchema.parse(req.body);
      const album = await updateStationAlbum({
        userId: req.user.id,
        albumId,
        ...body,
        audit: { ipHash: hashRequestIp(req.ip), userAgent: req.get("user-agent") || "" },
      });
      if (!album) {
        throw new HttpError(404, "Album not found");
      }
      res.json({ data: album });
    }),
  );

  app.delete(
    "/api/station/albums/:albumId",
    authenticate,
    asyncHandler(async (req, res) => {
      const { albumId } = stationAlbumParamsSchema.parse(req.params);
      const deleted = await deleteOwnedStationAlbum({
        userId: req.user.id,
        albumId,
        audit: { ipHash: hashRequestIp(req.ip), userAgent: req.get("user-agent") || "" },
      });
      if (!deleted) {
        throw new HttpError(404, "Album not found");
      }
      res.status(204).send();
    }),
  );
}
