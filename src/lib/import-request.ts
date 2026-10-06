// Shared by the preview and commit routes. SERVER ONLY.
import { parseArtatixWorkbook } from "./artatix/parse.ts";
import { planImport, type ImportPlan } from "./import.ts";

export function requireSalt(): string {
  const salt = process.env.NIK_HASH_SALT;
  if (!salt) {
    throw new Error(
      "NIK_HASH_SALT is not set. Identity numbers cannot be hashed for dedup " +
      "without it, so imports are blocked. Add it to .env.local.",
    );
  }
  return salt;
}

export async function planFromRequest(req: Request): Promise<{
  filename: string;
  plan: ImportPlan;
  parsed: ReturnType<typeof parseArtatixWorkbook>;
}> {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new Error("No file was uploaded");
  if (file.size > 10 * 1024 * 1024) throw new Error("The export must be smaller than 10 MB");

  const parsed = parseArtatixWorkbook(Buffer.from(await file.arrayBuffer()));
  if (parsed.rows.length > 20_000) throw new Error("An import can contain at most 20,000 ticket rows");
  return { filename: file.name, parsed, plan: planImport(parsed, requireSalt()) };
}
