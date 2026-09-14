// Turns a raw Postgres/PostgREST error into something an operator can read.
// A constraint name like "people_regency_code_fkey" means nothing to someone
// importing a spreadsheet — it should never reach the screen unexplained.
export function friendlyDbError(e: unknown): Error {
  if (e instanceof Error && !("code" in e)) return e;

  const err = e as { code?: string; message?: string } | null;
  const code = err?.code;

  if (code === "23503") {
    // Foreign key violation — something referenced a row this database
    // doesn't have. Root cause is normally a missing setup step, not bad
    // data in the file, so send the operator to fix the setup rather than
    // the export.
    return new Error(
      "The import referenced something this database doesn't have set up yet " +
      "(a missing event, tier, or reference record). This is a database setup " +
      "gap, not a problem with your file — try again, and tell an admin if it repeats.",
    );
  }
  if (code === "23505") {
    return new Error(
      "Something in this import collides with data that's already there in a way " +
      "the system couldn't reconcile automatically. Re-importing the same file is " +
      "safe to retry.",
    );
  }
  if (code === "42501") {
    return new Error("You don't have permission to save this. Ask an admin to check your role.");
  }
  return new Error(err?.message || "Saving to the database failed unexpectedly.");
}
