/**
 * React resets a form after its action runs, even when the action reports an
 * error. Actions return what was typed (never passwords) so the form can show
 * it again; `attempt` changes on every error so the form remounts with it.
 */
export interface Echo {
  values?: Record<string, string>;
  attempt?: number;
}

export const echo = (previous: Echo, form: FormData, fields: readonly string[]): Required<Echo> => ({
  values: Object.fromEntries(fields.map((field) => [field, String(form.get(field) ?? "")])),
  attempt: (previous.attempt ?? 0) + 1,
});
