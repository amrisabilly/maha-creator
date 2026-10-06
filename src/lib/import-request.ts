// Shared by the preview and commit routes. SERVER ONLY.
import * as XLSX from "xlsx";
import { parseArtatixWorkbook, type Preamble } from "./artatix/parse.ts";
import { planImport, type ImportPlan } from "./import.ts";
import { isYesplisWorkbook, parseYesplisWorkbook, planYesplis } from "./yesplis.ts";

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

/** What the importer shows about the file, whichever platform it came from. */
export type ParsedSummary = {
  format: "artatix" | "yesplis";
  eventName: string | null;
  headerRow: number;
  preamble: Preamble;
  /** Yesplis: the city question's column, when the export has one. */
  cityColumn?: string | null;
};

/** Reads an Artatix or a Yesplis export, telling them apart by their columns. */
export async function planFromRequest(req: Request): Promise<{
  filename: string;
  plan: ImportPlan;
  parsed: ParsedSummary;
}> {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new Error("No file was uploaded");
  if (file.size > 10 * 1024 * 1024) throw new Error("The export must be smaller than 10 MB");
  const buf = Buffer.from(await file.arrayBuffer());

  const wb = XLSX.read(buf, { type: "buffer" });
  if (isYesplisWorkbook(wb)) {
    const yp = parseYesplisWorkbook(wb);
    if (yp.rows.length > 20_000) throw new Error("An import can contain at most 20,000 ticket rows");
    return {
      filename: file.name,
      plan: planYesplis(yp),
      parsed: {
        format: "yesplis", eventName: yp.eventName, headerRow: yp.headerRow, cityColumn: yp.cityColumn ?? null,
        // An attendee list holds active tickets from every channel; it names no session.
        preamble: { sessionName: null, exportedAtRaw: yp.exportedAtRaw, channel: "all", status: "aktif", period: null },
      },
    };
  }

  const parsed = parseArtatixWorkbook(buf);
  if (parsed.rows.length > 20_000) throw new Error("An import can contain at most 20,000 ticket rows");
  return {
    filename: file.name,
    parsed: { format: "artatix", eventName: null, headerRow: parsed.headerRow, preamble: parsed.preamble },
    plan: planImport(parsed, requireSalt()),
  };
}
