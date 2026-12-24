export function matchesAdminProjectSearch(
  query: string,
  values: readonly (string | null | undefined)[]
): boolean {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  return (
    !normalizedQuery ||
    values.some((value) =>
      value?.toLocaleLowerCase().includes(normalizedQuery)
    )
  );
}
