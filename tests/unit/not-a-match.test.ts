import { test } from "node:test";
import assert from "node:assert/strict";
import { dropNotAMatch } from "@/lib/search/reading/not-a-match";

test("a search for vitamin B9, however it's typed, never gets Folate from the AI", () => {
  for (const q of ["vitamin b9", "viatmin b9", "vit b9", "B9", "b 9", "vitamin b-9", "VITAMIN B9 test"]) {
    assert.deepEqual(dropNotAMatch(q, ["FOLI", "VITB9", "VITB"]), ["VITB9", "VITB"], q);
  }
});

test("other searches keep Folate", () => {
  assert.deepEqual(dropNotAMatch("folate", ["FOLI"]), ["FOLI"]);
  assert.deepEqual(dropNotAMatch("anemia", ["FOLI", "VITB"]), ["FOLI", "VITB"]);
  assert.deepEqual(dropNotAMatch("b12", ["VITB", "FOLI"]), ["VITB", "FOLI"]);
  assert.deepEqual(dropNotAMatch("b90", ["FOLI"]), ["FOLI"]);
});
