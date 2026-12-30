import assert from "node:assert/strict";
import test from "node:test";
import { hashToken, signAccessToken, verifyAccessToken } from "./lib/tokens.js";

test("access tokens round-trip claims", () => {
  const token = signAccessToken({
    sub: "user-1",
    email: "admin@gbtf.local",
    roles: ["super_administrator"],
    permissions: ["platform.manage"],
  });
  const claims = verifyAccessToken(token);
  assert.equal(claims.sub, "user-1");
  assert.equal(claims.email, "admin@gbtf.local");
  assert.deepEqual(claims.roles, ["super_administrator"]);
});

test("refresh token hashes are stable and not reversible", () => {
  const hash = hashToken("refresh-token-value");
  assert.equal(hash, hashToken("refresh-token-value"));
  assert.notEqual(hash, "refresh-token-value");
});
