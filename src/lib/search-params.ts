/** Search params from the URL, which may repeat a key (`?q=a&q=b`). */
export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The first value of a search param, or "" when it is missing. */
export const param = (value: string | string[] | undefined) => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));
