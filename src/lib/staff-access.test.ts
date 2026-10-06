import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireStaff } from "./staff-access.ts";

function client(user: boolean, staff: unknown, error: unknown = null) {
  return { auth:{getUser:async()=>({data:{user:user ? {id:"operator"} : null},error:null})},
    rpc:async()=>({data:staff,error}) } as unknown as SupabaseClient;
}
test("real sends fail closed with no database, even when providers exist",async()=>{
  await assert.rejects(requireStaff(null),{status:409});
});
test("real sends require an authenticated user",async()=>{
  await assert.rejects(requireStaff(client(false,true)),{status:401});
});
test("viewer and pending roles cannot invoke real delivery",async()=>{
  await assert.rejects(requireStaff(client(true,false)),{status:403});
});
test("role lookup failures never authorize delivery",async()=>{
  await assert.rejects(requireStaff(client(true,true,new Error("offline"))),{status:403});
});
test("only an explicit boolean staff result authorizes delivery",async()=>{
  await assert.rejects(requireStaff(client(true,"true")),{status:403});
  const db = client(true,true);
  assert.equal(await requireStaff(db),db);
});
