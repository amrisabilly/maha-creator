"use client";
import { useEffect, useMemo, useState } from "react";
import { filterPeople } from "@/lib/filter";
import { summarizeAudience, type AudienceSummary } from "@/lib/audience";
import type { Filters, Person } from "@/lib/types";

export function useAudience(people: Person[], initial: AudienceSummary, filters: Filters,
  remote: boolean, eventIds: string[], page = 0, size = 100) {
  const [response,setResponse] = useState({ people,summary:initial });
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState<string | null>(null);
  const filterKey = JSON.stringify(filters);
  useEffect(()=>{
    if (!remote) return;
    const controller = new AbortController();
    const timer = setTimeout(async ()=>{
      setLoading(true); setError(null);
      try {
        const res = await fetch("/api/people/query",{ method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({ filter:JSON.parse(filterKey),page,size }),signal:controller.signal });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Could not load this audience");
        if (!controller.signal.aborted) setResponse(json);
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not load this audience");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    },250);
    return ()=>{ clearTimeout(timer); controller.abort(); };
  },[filterKey,page,remote,size]);
  const demo = useMemo(()=>remote ? null : ({ people:filterPeople(people,filters),
    summary:summarizeAudience(people,filters,eventIds) }),[remote,people,filters,eventIds]);
  return { ...(demo ?? response),loading,error };
}
