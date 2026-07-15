/// <reference lib="deno.ns" />
import { assert } from "jsr:@std/assert";
import { matchProjectTags } from "./project-filter.ts";

Deno.test("matchProjectTags: empty filter passes", () => {
	const byId = new Map<number, string[]>([[1, ["alpha", "beta"]]]);
	assert(
		matchProjectTags(1, new Set<string>(), byId),
	);
});

Deno.test("matchProjectTags: hit when project tag in filter", () => {
	const byId = new Map<number, string[]>([[1, ["alpha", "beta"]]]);
	assert(
		matchProjectTags(1, new Set(["beta"]), byId),
	);
});

Deno.test("matchProjectTags: miss when no overlap", () => {
	const byId = new Map<number, string[]>([[1, ["alpha", "beta"]]]);
	assert(
		!matchProjectTags(1, new Set(["gamma"]), byId),
	);
});

Deno.test("matchProjectTags: project with no tags misses", () => {
	const byId = new Map<number, string[]>([]);
	assert(
		!matchProjectTags(99, new Set(["alpha"]), byId),
	);
});

Deno.test("matchProjectTags: project mapped to empty array misses", () => {
	const byId = new Map<number, string[]>([[1, []]]);
	assert(
		!matchProjectTags(1, new Set(["alpha"]), byId),
	);
});
