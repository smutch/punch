export function matchProjectTags(
	projectId: number,
	filterProjectTags: Set<string>,
	projectTagsById: Map<number, string[]>,
): boolean {
	if (filterProjectTags.size === 0) return true
	const tags = projectTagsById.get(projectId) ?? []
	return tags.some((t) => filterProjectTags.has(t))
}
