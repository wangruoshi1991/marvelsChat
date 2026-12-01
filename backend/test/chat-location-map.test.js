import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import sharp from "sharp";
import { createChatLocationMap } from "../src/chat-location-map.js";
import { HttpError } from "../src/http-error.js";
import { createRequestErrorHandler } from "../src/request-observability.js";
import { registerChatLocationRoutes } from "../src/routes/chat-location-routes.js";

const provider = {
  tileUrlTemplate: "https://maps.example.invalid/raster/{z}/{x}/{y}.png",
  tileAttribution: "Example dataset ©",
  searchUrl: "https://places.example.invalid/search",
  userAgent: "Miaoxun fixture",
};

test("location providers require explicit HTTPS configuration and attribution", () => {
  const map = createChatLocationMap({
    ...provider,
    tileAttribution: "",
    searchUrl: "http://places.example.invalid/search",
  });
  assert.deepEqual(map.availability, { map: false, search: false, attribution: "" });
  for (const tileUrlTemplate of [
    "https://{x}.maps.example.invalid/{z}/{y}",
    "https://a:b@maps.example.invalid/{z}/{x}/{y}",
    "https://maps.example.invalid/{z}/{x}/{y}#bad",
    "https://maps.example.invalid/{z}/{x}",
  ]) {
    assert.equal(createChatLocationMap({ ...provider, tileUrlTemplate }).availability.map, false);
  }
});

test("tile loads are same-origin with redirects disabled, share eligible responses, and reject invalid raster images", async () => {
  const image = await sharp({
    create: { width: 256, height: 256, channels: 3, background: "#224466" },
  }).png().toBuffer();
  const calls = [];
  const map = createChatLocationMap(provider, async (url, options) => {
    calls.push({ url, options });
    return new Response(image, {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=60" },
    });
  });
  const coordinates = { z: 12, x: 4, y: 9 };
  const tiles = await Promise.all([map.tile(coordinates), map.tile(coordinates)]);
  assert.deepEqual(tiles, [{ bytes: image, type: "image/png" }, { bytes: image, type: "image/png" }]);
  assert.deepEqual(await map.tile(coordinates), tiles[0]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.href, "https://maps.example.invalid/raster/12/4/9.png");
  assert.equal(calls[0].options.redirect, "error");
  assert.equal(calls[0].options.headers.Authorization, undefined);

  const invalid = createChatLocationMap(provider, async () =>
    new Response(Buffer.alloc(512 * 1024 + 1), { headers: { "Content-Type": "image/png" } }),
  );
  await assert.rejects(invalid.tile(coordinates), { status: 502 });
});

test("nearby place search returns only named provider coordinates within the selected bounds", async () => {
  const data = [
    { place_id: 1, name: "Example place", lat: "31.231", lon: "121.471", display_name: "Example place, Test street" },
    { place_id: 1, name: "Duplicate", lat: 31.231, lon: 121.471 },
    { place_id: 2, name: "Outside", lat: 31.431, lon: 121.471 },
    { place_id: 3, name: "No coordinate", lat: null, lon: 121.471 },
    { place_id: 4, name: "Invalid coordinate", lat: [], lon: 121.471 },
  ];
  let requestUrl;
  const map = createChatLocationMap(provider, async (url, options) => {
    requestUrl = url;
    assert.equal(options.redirect, "error");
    assert.equal(options.headers["User-Agent"], provider.userAgent);
    return new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });
  });
  const places = await map.search({ latitude: 31.23, longitude: 121.47, query: "Example place&limit=200" });
  assert.deepEqual(places, [{
    id: "1", label: "Example place", address: "Example place, Test street",
    latitude: 31.231, longitude: 121.471,
  }]);
  assert.equal(requestUrl.searchParams.get("q"), "Example place&limit=200");
  assert.equal(requestUrl.searchParams.get("limit"), "12");
  assert.equal(requestUrl.searchParams.get("bounded"), "1");
});

test("chat map HTTP endpoints require authentication, validate the selection, and limit provider requests", async () => {
  const app = express();
  app.use(express.json());
  const providerCalls = [];
  registerChatLocationRoutes(app, {
    authenticate: (req, _res, next) => {
      if (req.get("Authorization") !== "Bearer fixture") return next(new HttpError(401, "Authentication required."));
      req.user = { id: "fixture" };
      next();
    },
    asyncHandler: route => (req, res, next) => Promise.resolve(route(req, res)).catch(next),
    limits: { searchesPerMinute: 2, tilesPerMinute: 12 },
    map: {
      availability: { map: true, search: true, attribution: "Fixture" },
      tile: async coordinates => {
        providerCalls.push(coordinates);
        return { bytes: Buffer.from([0]), type: "image/png" };
      },
      search: async query => {
        providerCalls.push(query);
        return [];
      },
    },
  });
  app.use(createRequestErrorHandler({ production: true, logger: { error() {} } }));
  const server = await new Promise(resolve => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}/api/location/chat-map`;
  const auth = { Authorization: "Bearer fixture" };
  const search = (body, headers = auth) => fetch(`${base}/places`, {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  try {
    const body = { latitude: 31.23, longitude: 121.47, query: "Example" };
    assert.equal((await fetch(base)).status, 401);
    assert.equal((await fetch(`${base}/tiles/3/0/0`)).status, 401);
    assert.equal((await search(body, {})).status, 401);
    assert.equal((await fetch(`${base}/tiles/3/8/0`, { headers: auth })).status, 400);
    const response = await fetch(`${base}/tiles/3/1/2`, { headers: auth });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("content-type"), "image/png");
    await response.arrayBuffer();
    assert.deepEqual(providerCalls, [{ z: 3, x: 1, y: 2 }]);
    assert.equal((await search(body)).status, 200);
    assert.equal((await search(body)).status, 429);
    assert.deepEqual(providerCalls.at(-1), body);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
