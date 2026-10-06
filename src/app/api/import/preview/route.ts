import { NextResponse } from "next/server";
import { planFromRequest } from "@/lib/import-request";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { filename, parsed, plan } = await planFromRequest(req);
    return NextResponse.json({
      filename,
      format: parsed.format,
      eventName: parsed.eventName,
      headerRow: parsed.headerRow,
      preamble: parsed.preamble,
      cityColumn: parsed.cityColumn ?? null,
      // People whose province the city column gave.
      regionsFromCity: plan.people.filter((p) => p.province_code && p.demographics_source !== "nik").length,
      stats: plan.stats,
      tiers: plan.tiers,
      sessions: plan.sessions,
      errors: plan.errors,
      demographics_failures: plan.demographics_failures,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
