import assert from "node:assert/strict";
import test from "node:test";
import { createArchiveApp } from "../src/archive-app.js";
import { productArchive } from "../src/archive-data.js";
import { assertArchiveData } from "../src/archive-validation.js";

test("archive data matches the expected public shape", () => {
  assert.doesNotThrow(() => assertArchiveData(productArchive));
});

test("archive app serves health, archive data, demo flow, and retired routes", async (t) => {
  const app = createArchiveApp({
    now: () => 1_000,
    randomId: createDeterministicRandomId(),
  });
  const server = await listen(app);
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(() => close(server));

  const health = await requestJson(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  assert.equal(health.body.mode, "archive");

  const archive = await requestJson(`${baseUrl}/api/archive`);
  assert.equal(archive.status, 200);
  assert.equal(archive.body.status.state, "retired");

  const missingFields = await postJson(`${baseUrl}/api/demo/authorize`, {});
  assert.equal(missingFields.status, 400);
  assert.equal(missingFields.body.error, "invalid_request");

  const blockedIdentity = await postJson(`${baseUrl}/api/demo/authorize`, {
    clientId: "demo_client_workboard",
    redirectUri: "https://workboard.example/callback",
    email: "builder@authnest.com",
  });
  assert.equal(blockedIdentity.status, 403);
  assert.equal(blockedIdentity.body.error, "access_denied");

  const authorization = await postJson(`${baseUrl}/api/demo/authorize`, {
    clientId: "demo_client_workboard",
    redirectUri: "https://workboard.example/callback",
    email: "sathwik@authnest.com",
  });
  assert.equal(authorization.status, 201);
  assert.match(authorization.body.code, /^demo_code_/);
  assert.equal(
    authorization.body.redirectUri,
    `https://workboard.example/callback?code=${authorization.body.code}&state=archive-demo`
  );

  const token = await postJson(`${baseUrl}/api/demo/token`, {
    code: authorization.body.code,
  });
  assert.equal(token.status, 200);
  assert.equal(token.body.token_type, "Bearer");
  assert.equal(token.body.userinfo.email, "sathwik@authnest.com");

  const replayedToken = await postJson(`${baseUrl}/api/demo/token`, {
    code: authorization.body.code,
  });
  assert.equal(replayedToken.status, 400);
  assert.equal(replayedToken.body.error, "invalid_grant");

  const retiredOauth = await requestJson(`${baseUrl}/oauth2/authorize`);
  assert.equal(retiredOauth.status, 410);
  assert.equal(retiredOauth.body.status, "sunset");

  const retiredApi = await requestJson(`${baseUrl}/api/users`);
  assert.equal(retiredApi.status, 410);
  assert.equal(retiredApi.body.status, "sunset");

  const fallback = await fetch(`${baseUrl}/demo-page`);
  assert.equal(fallback.status, 200);
  assert.match(await fallback.text(), /Authnest Product Archive/);
});

function createDeterministicRandomId() {
  let nextId = 0;

  return () => {
    nextId += 1;
    return String(nextId).padStart(12, "0");
  };
}

function listen(app) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, "127.0.0.1");
    server.once("listening", () => resolve(server));
    server.once("error", reject);
  });
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

async function requestJson(url) {
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
    },
  });

  return {
    status: response.status,
    body: await response.json(),
  };
}

async function postJson(url, body) {
  const response = await fetch(url, {
    body: JSON.stringify(body),
    headers: {
      accept: "application/json",
      "content-type": "application/json",
    },
    method: "POST",
  });

  return {
    status: response.status,
    body: await response.json(),
  };
}
