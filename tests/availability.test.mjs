import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { promisify } from "node:util";

const run = promisify(execFile);
const form = '<form><input type="password" autoComplete="current-password"></form>';

test("the public availability check detects a failed SQL login, setup mode and a missing API guard", async t => {
  let login = 200, html = form, api = 401;
  const calls = [];
  const server = createServer((request, response) => {
    calls.push([request.method, request.url, request.headers.authorization, request.headers.cookie]);
    if (request.url === "/login") {
      response.writeHead(login, { "Content-Type": "text/html" });
      response.end(html);
    } else {
      response.writeHead(api, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: "private-message" }));
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const check = () => run(process.execPath, ["scripts/check-availability.mjs", "http://127.0.0.1:" + server.address().port]);
  const rejects = pattern => assert.rejects(check(), error => {
    assert.match(error.stderr, pattern);
    assert.doesNotMatch(error.stdout + error.stderr, /private-message/);
    return true;
  });
  await check();
  assert.deepEqual(calls, [["GET", "/login", undefined, undefined], ["GET", "/api/brain", undefined, undefined]]);
  login = 500;
  await rejects(/HTTP 500/);
  login = 200;
  html = '<input autocomplete="new-password">';
  await rejects(/Anmeldeformular fehlt/);
  html = form;
  api = 200;
  await rejects(/HTTP 401/);
});
