import { NextResponse } from "next/server";
import { getAudienceSummary, getPeoplePage } from "@/lib/data";
import { parseFilters } from "@/lib/campaign-request";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  try {
    const db = await createClient();
    if (db) {
      const { data,error } = await db.auth.getUser();
      if (error || !data.user) return NextResponse.json({error:"Not signed in"},{status:401});
      const role = await db.rpc("app_role");
      if (role.error || !["admin","operator","viewer"].includes(role.data)) {
        return NextResponse.json({error:"Your account is awaiting approval"},{status:403});
      }
    }
    const { filter,page = 0,size = 100 } = await req.json();
    const f = parseFilters(filter ?? {});
    const [people,summary] = await Promise.all([getPeoplePage(f,page,size),getAudienceSummary(f)]);
    return NextResponse.json({people,summary});
  } catch (e) {
    return NextResponse.json({error:e instanceof Error ? e.message : "Audience query failed"},{status:400});
  }
}
