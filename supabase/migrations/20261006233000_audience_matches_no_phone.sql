-- audience_matches (kept for compatibility; the app filters through
-- audience_conditions) concatenated the phone into the search text, so a
-- person with no phone — possible since Yesplis imports — never matched any
-- search. Same logic, phone coalesced.
create or replace function public.audience_matches(p public.people_directory,f jsonb) returns boolean
language sql stable security invoker set search_path = public, pg_temp as $$
select
  (coalesce(trim(f->>'q'),'') = '' or position(lower(trim(f->>'q')) in lower(p.full_name||' '||coalesce(p.email,'')||' '||coalesce(p.phone_e164,''))) > 0)
  and (coalesce(jsonb_array_length(f->'ageBands'),0)=0 or p.age_band=any(public.filter_values(f->'ageBands')))
  and (coalesce(jsonb_array_length(f->'genders'),0)=0 or p.gender=any(public.filter_values(f->'genders')))
  and (coalesce(jsonb_array_length(f->'provinces'),0)=0 or p.province_code=any(public.filter_values(f->'provinces')))
  and (coalesce(jsonb_array_length(f->'bands'),0)=0 or p.band=any(public.filter_values(f->'bands')))
  and (coalesce(jsonb_array_length(f->'brands'),0)=0 or p.brands && public.filter_values(f->'brands'))
  and not (p.brands && public.filter_values(f->'excludeBrands'))
  and (coalesce(jsonb_array_length(f->'events'),0)=0 or case when f->>'eventMatch' = 'all' then p.event_ids @> public.filter_values(f->'events') else p.event_ids && public.filter_values(f->'events') end)
  and not (p.event_ids && public.filter_values(f->'excludeEvents'))
  and not exists (select 1 from jsonb_array_elements_text(f->'segments') sg where coalesce(p.segments->>sg,'false') <> 'true')
  and (coalesce(f->>'reachable','') <> 'wa' or p.phone_e164 is not null)
  and (coalesce(f->>'reachable','') <> 'email' or p.email is not null)
$$;
