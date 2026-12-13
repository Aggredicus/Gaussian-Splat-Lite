import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Original fork base, reviewed against the repository history.
const base="36731fda476ac7b050b6419ba9e40fc3cdb476b7";
const changed=execFileSync("git",["diff","--no-renames","--name-only","-z","--diff-filter=M",base,"HEAD"],{encoding:"utf8"}).split("\0").filter(Boolean);
const missing=changed.filter(path=>!readFileSync(path,"utf8").slice(0,2048).includes("Modified by contributors to the Aggredicus fork"));
assert.deepEqual(missing,[],"Modified inherited files need prominent notices. Binary/structured exceptions require explicit reviewed handling.");
console.log("Verified fork modification notices on "+changed.length+" inherited files.");
