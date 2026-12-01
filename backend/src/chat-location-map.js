import { config } from "./config.js";
import { HttpError } from "./http-error.js";
import sharp from "sharp";

const maxTileBytes = 512 * 1024;
const maxPlaceResponseBytes = 256 * 1024;
const tileTypes = new Set(["image/png", "image/jpeg", "image/webp"]);
const nearbyLatitudeDegrees = 0.054;
const placeLimit = 12;
const maxCachedTiles = 96;
const maxTileCacheSeconds = 120;

function httpsEndpoint(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password && !url.hash) return url;
  } catch {
    // Invalid settings are exposed as an unavailable provider.
  }
  return null;
}

function tileEndpoint(template, coordinates) {
  const variables = ["{z}", "{x}", "{y}"];
  if (typeof template !== "string" || !variables.every(name => template.includes(name))) return null;
  const replaced = template.replace(/\{[zxy]\}/g, term => String(coordinates[term[1]]));
  if (/[{}]/.test(replaced)) return null;
  const authority = /^https:\/\/([^/?#]+)/i.exec(template)?.[1];
  if (!authority || /[{}]/.test(authority)) return null;
  return httpsEndpoint(replaced);
}

async function readBounded(response, limit) {
  const reader = response.body?.getReader();
  if (!reader) throw new HttpError(502, "Location provider returned an empty response.");
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw new HttpError(502, "Location provider response is too large.");
      chunks.push(value);
    }
  } finally {
    // Also releases the upstream connection when a response exceeds the limit.
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}

function cacheSeconds(headers) {
  const policy = headers.get("cache-control") || "";
  if (/\b(?:no-store|no-cache|private)\b/i.test(policy) || headers.has("vary")) return 0;
  const maxAge = Number(/(?:^|,)\s*max-age=(\d+)/i.exec(policy)?.[1]);
  const age = Number(headers.get("age"));
  return Number.isFinite(maxAge) && Number.isFinite(age)
    ? Math.max(0, Math.min(maxAge - Math.max(0, age), maxTileCacheSeconds))
    : 0;
}

function text(value, length) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, length).trim() : "";
}

function providerNumber(value) {
  if (typeof value === "number") return value;
  return typeof value === "string" && value.trim() ? Number(value) : NaN;
}

export function createChatLocationMap(settings = config.chatLocationMap, fetchProvider = fetch) {
  const userAgent = settings.userAgent;
  const attribution = text(settings.tileAttribution, 160);
  const hasUserAgent = typeof userAgent === "string" && userAgent.length > 0 && /^[\x20-\x7E]+$/.test(userAgent);
  const tileTemplate = hasUserAgent && attribution && tileEndpoint(settings.tileUrlTemplate, { z: 0, x: 0, y: 0 })
    ? settings.tileUrlTemplate
    : "";
  const searchEndpoint = hasUserAgent && httpsEndpoint(settings.searchUrl);
  const availability = {
    map: Boolean(tileTemplate),
    search: Boolean(searchEndpoint),
    attribution: tileTemplate ? attribution : "",
  };
  const tiles = new Map();
  const tileRequests = new Map();

  async function providerResponse(url, accept, consume) {
    const signal = AbortSignal.timeout(6000);
    try {
      const response = await fetchProvider(url, {
        headers: { Accept: accept, "User-Agent": userAgent },
        redirect: "error",
        signal,
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => undefined);
        throw new HttpError(response.status === 429 ? 503 : 502, "Location provider is unavailable.");
      }
      return await consume(response);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(
        signal.aborted ? 504 : 502,
        signal.aborted ? "Location provider request timed out." : "Location provider request failed.",
      );
    }
  }

  return {
    availability,
    async tile(coordinates) {
      const url = tileTemplate && tileEndpoint(tileTemplate, coordinates);
      if (!url) throw new HttpError(503, "Chat map tiles are not configured.");
      const key = `${coordinates.z}:${coordinates.x}:${coordinates.y}`;
      const cached = tiles.get(key);
      if (cached && cached.expiresAt > Date.now()) return cached.tile;
      tiles.delete(key);
      if (tileRequests.has(key)) return tileRequests.get(key);
      if (tileRequests.size >= 24) throw new HttpError(503, "Chat map tiles are busy.");
      const loading = providerResponse(url, "image/png,image/jpeg,image/webp", async response => {
        const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
        const bytes = await readBounded(response, maxTileBytes);
        if (!tileTypes.has(type)) throw new HttpError(502, "Map provider did not return a supported tile image.");
        const { width, height, format, pages } = await sharp(bytes, { limitInputPixels: 256 * 256 }).metadata();
        if (width !== 256 || height !== 256 || type !== `image/${format}` || (pages && pages !== 1)) {
          throw new HttpError(502, "Map provider returned an invalid tile image.");
        }
        const tile = { bytes, type };
        const lifetime = cacheSeconds(response.headers);
        if (lifetime) {
          if (tiles.size >= maxCachedTiles) tiles.delete(tiles.keys().next().value);
          tiles.set(key, { tile, expiresAt: Date.now() + lifetime * 1000 });
        }
        return tile;
      }).finally(() => {
        tileRequests.delete(key);
      });
      tileRequests.set(key, loading);
      return loading;
    },
    async search({ latitude, longitude, query }) {
      if (!searchEndpoint) throw new HttpError(503, "Nearby place search is not configured.");
      const url = new URL(searchEndpoint);
      // A six-kilometre half-width, adjusted for latitude. At the antimeridian
      // this query stays on the selected side to keep the viewbox unambiguous.
      const longitudeDegrees = nearbyLatitudeDegrees / Math.max(0.02, Math.cos(latitude * Math.PI / 180));
      const west = Math.max(-180, longitude - longitudeDegrees);
      const east = Math.min(180, longitude + longitudeDegrees);
      const south = Math.max(-90, latitude - nearbyLatitudeDegrees);
      const north = Math.min(90, latitude + nearbyLatitudeDegrees);
      url.searchParams.set("q", query);
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("addressdetails", "1");
      url.searchParams.set("bounded", "1");
      url.searchParams.set("limit", String(placeLimit));
      url.searchParams.set("viewbox", [west, north, east, south].join(","));
      return providerResponse(url, "application/json", async response => {
        const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
        const bytes = await readBounded(response, maxPlaceResponseBytes);
        if (type !== "application/json" && type !== "application/geo+json") {
          throw new HttpError(502, "Place provider did not return JSON.");
        }
        const payload = JSON.parse(bytes.toString("utf8"));
        if (!Array.isArray(payload)) throw new HttpError(502, "Place provider returned an invalid response.");
        const places = new Map();
        for (const entry of payload.slice(0, placeLimit)) {
          const lat = providerNumber(entry?.lat);
          const lon = providerNumber(entry?.lon);
          const address = text(entry?.display_name, 512);
          const label = text(entry?.name, 160) || text(address.split(",")[0], 160);
          const id = text(String(entry?.place_id ?? ""), 96);
          if (
            !id || !label || !Number.isFinite(lat) || !Number.isFinite(lon) ||
            lat < south || lat > north || lon < west || lon > east ||
            places.has(id)
          ) continue;
          places.set(id, {
            id, latitude: lat, longitude: lon, label,
            ...(address && address !== label ? { address } : {}),
          });
        }
        return [...places.values()];
      });
    },
  };
}
