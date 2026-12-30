import assert from "node:assert/strict";
import test from "node:test";
import { audienceWhere, canBroadcast, excerpt, orderForPopup } from "./lib/announcements.js";

test("only published, real announcements are sent out", () => {
  const post = { contentType: "ANNOUNCEMENT", status: "PUBLISHED", published: true, archivedAt: null, isDemo: false };
  assert.equal(canBroadcast(post), true);
  assert.equal(canBroadcast({ ...post, contentType: "NEWS" }), false);
  assert.equal(canBroadcast({ ...post, status: "PENDING_REVIEW", published: false }), false);
  assert.equal(canBroadcast({ ...post, isDemo: true }), false);
  assert.equal(canBroadcast({ ...post, archivedAt: new Date() }), false);
});

test("restricted announcements only reach administrators", () => {
  assert.deepEqual(audienceWhere("PUBLIC"), { deletedAt: null, status: "ACTIVE" });
  assert.deepEqual(audienceWhere("REGISTERED"), audienceWhere("PUBLIC"));
  assert.ok(audienceWhere("ADMIN").OR);
  assert.ok(audienceWhere("RESTRICTED").roles);
});

test("alerts carry a short excerpt and urgent announcements come first", () => {
  assert.equal(excerpt("Hello\n\nthere"), "Hello there");
  const short = excerpt("word ".repeat(100));
  assert.ok(short.length <= 181 && short.endsWith("word…"));
  const list = orderForPopup([
    { id: "new", priority: "NORMAL", publishedAt: new Date(3) },
    { id: "urgent", priority: "HIGH", publishedAt: new Date(1) },
    { id: "old", priority: "NORMAL", publishedAt: new Date(2) },
  ]);
  assert.deepEqual(list.map((item) => item.id), ["urgent", "new", "old"]);
});
