alter table public.campaigns add column request_key uuid;
alter table public.campaigns add column request_hash text;
create unique index campaigns_request_key on public.campaigns (created_by, request_key);
alter table public.campaign_recipients add column payload jsonb;
-- Operator test sends need no customer record.
alter table public.campaign_recipients alter column person_id drop not null;
alter table public.campaign_recipients add column lease_token uuid;
alter table public.campaign_recipients add column leased_at timestamptz;
create index campaign_recipient_queue on public.campaign_recipients (status, campaign_id, id);

-- One transaction persists both the campaign and its complete recipient snapshot.
-- A repeated request key returns the existing job; different content is refused.
create function public.enqueue_campaign(job jsonb, recipients_json jsonb, idempotency_key uuid, content_hash text)
returns uuid language plpgsql security invoker set search_path = public, pg_temp as $$
declare campaign_id_out uuid; existing_hash text;
begin
  if auth.uid() is null or public.is_staff() is not true then
    raise insufficient_privilege using message = 'Staff access required';
  end if;
  if idempotency_key is null or content_hash is null or jsonb_typeof(recipients_json) <> 'array' then
    raise invalid_parameter_value using message = 'Invalid campaign request';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || idempotency_key::text, 0));
  select id, request_hash into campaign_id_out, existing_hash from public.campaigns
    where created_by = auth.uid() and request_key = idempotency_key;
  if found then
    if existing_hash is distinct from content_hash then
      raise invalid_parameter_value using message = 'This request key was already used for different content';
    end if;
    return campaign_id_out;
  end if;
  insert into public.campaigns (name, channel, template_id, filter, status, dry_run,
    recipients, est_cost_idr, created_by, request_key, request_hash)
  values (job->>'name', job->>'channel', (job->>'template_id')::uuid, job->'filter',
    case when jsonb_array_length(recipients_json) = 0 then 'sent' else 'sending' end,
    false, jsonb_array_length(recipients_json), (job->>'est_cost_idr')::bigint,
    auth.uid(), idempotency_key, content_hash)
  returning id into campaign_id_out;
  insert into public.campaign_recipients (campaign_id, person_id, channel, status, payload, cost_idr)
  select campaign_id_out, (r->>'person_id')::uuid, job->>'channel', 'queued', r->'payload',
    (job->>'unit_cost_idr')::bigint from jsonb_array_elements(recipients_json) r;
  insert into public.audit_log (action, detail, row_count) values
    ('campaign_queued', jsonb_build_object('campaignId', campaign_id_out), jsonb_array_length(recipients_json));
  return campaign_id_out;
end $$;

-- Invoker functions preserve table policies. Workers use a server-only service
-- key; signed-in staff can process their own jobs, admins can process any job.
create function public.claim_campaign_recipients(job_id uuid default null, batch_size int default 10)
returns setof public.campaign_recipients
language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  if current_user <> 'service_role' and (auth.uid() is null or public.is_staff() is not true) then
    raise insufficient_privilege using message = 'Staff access required';
  end if;
  if batch_size < 1 or batch_size > 20 then
    raise invalid_parameter_value using message = 'Worker batch size must be between 1 and 20';
  end if;
  -- A crashed worker may have reached the provider. Never silently re-send an
  -- expired lease: mark it unknown for operator reconciliation.
  update public.campaign_recipients r set status = 'unknown',
    error = 'Worker stopped before confirming delivery; reconcile with provider before resending', updated_at = now()
  from public.campaigns c where r.campaign_id = c.id and c.dry_run = false
    and (job_id is null or c.id = job_id)
    and (current_user = 'service_role' or c.created_by = auth.uid() or public.app_role() = 'admin')
    and r.status = 'sending' and r.leased_at < now() - interval '2 minutes';
  -- Respect withdrawals that arrived after the audience was queued.
  update public.campaign_recipients r set status = 'suppressed', error = 'Recipient opted out', updated_at = now()
  from public.campaigns c where r.campaign_id = c.id and c.dry_run = false
    and (job_id is null or c.id = job_id)
    and (current_user = 'service_role' or c.created_by = auth.uid() or public.app_role() = 'admin')
    and r.status = 'queued' and r.payload is not null
    and (select ce.granted from public.consent_events ce where ce.person_id = r.person_id and ce.channel = r.channel
         order by ce.created_at desc, ce.id desc limit 1) = false;
  return query
  with available as (
    select r.id from public.campaign_recipients r join public.campaigns c on c.id = r.campaign_id
    where r.status = 'queued' and r.payload is not null and c.dry_run = false and c.status = 'sending'
      and (job_id is null or c.id = job_id)
      and (current_user = 'service_role' or c.created_by = auth.uid() or public.app_role() = 'admin')
    order by r.id for update of r skip locked limit batch_size
  )
  update public.campaign_recipients r set status = 'sending', lease_token = gen_random_uuid(),
    leased_at = now(), updated_at = now() from available a where r.id = a.id returning r.*;
end $$;

create function public.finish_campaign_recipient(recipient_id uuid, token uuid, outcome text, provider text, failure text)
returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare changed int;
begin
  if current_user <> 'service_role' and (auth.uid() is null or public.is_staff() is not true) then
    raise insufficient_privilege using message = 'Staff access required';
  end if;
  if outcome not in ('sent','failed','unknown') or (outcome = 'sent' and nullif(provider, '') is null) then
    raise invalid_parameter_value using message = 'Invalid delivery result';
  end if;
  update public.campaign_recipients r set status = outcome, provider_id = provider,
    error = failure, sent_at = case when outcome = 'sent' then now() else null end,
    cost_idr = case when outcome = 'sent' then r.cost_idr else 0 end,
    updated_at = now()
  from public.campaigns c where r.id = recipient_id and r.campaign_id = c.id
    and r.status in ('sending','unknown') and r.lease_token = token
    and (current_user = 'service_role' or c.created_by = auth.uid() or public.app_role() = 'admin');
  get diagnostics changed = row_count;
  if changed <> 1 then raise invalid_parameter_value using message = 'Delivery lease no longer belongs to this worker'; end if;
end $$;

create function public.finalize_campaign_jobs(job_id uuid default null) returns void
language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  if current_user <> 'service_role' and (auth.uid() is null or public.is_staff() is not true) then
    raise insufficient_privilege using message = 'Staff access required';
  end if;
  with completed as (
    update public.campaigns c set status = case when exists (
      select 1 from public.campaign_recipients r where r.campaign_id = c.id and r.status in ('failed','unknown')
    ) then 'failed' else 'sent' end, sent_at = now()
    where c.status = 'sending' and c.dry_run = false and (job_id is null or c.id = job_id)
      and (current_user = 'service_role' or c.created_by = auth.uid() or public.app_role() = 'admin')
      and not exists (select 1 from public.campaign_recipients r where r.campaign_id = c.id and r.status in ('queued','sending'))
    returning c.id, c.status, c.created_by
  )
  insert into public.audit_log (actor_id, action, detail)
  select case when current_user = 'service_role' then created_by else auth.uid() end,
    'campaign_completed', jsonb_build_object('campaignId', id, 'status', status) from completed;
end $$;

revoke execute on function public.enqueue_campaign(jsonb,jsonb,uuid,text) from public, anon;
grant execute on function public.enqueue_campaign(jsonb,jsonb,uuid,text) to authenticated;
revoke execute on function public.claim_campaign_recipients(uuid,int) from public, anon;
revoke execute on function public.finish_campaign_recipient(uuid,uuid,text,text,text) from public, anon;
revoke execute on function public.finalize_campaign_jobs(uuid) from public, anon;
grant execute on function public.claim_campaign_recipients(uuid,int) to authenticated, service_role;
grant execute on function public.finish_campaign_recipient(uuid,uuid,text,text,text) to authenticated, service_role;
grant execute on function public.finalize_campaign_jobs(uuid) to authenticated, service_role;
-- Invoker functions still check helper execution privileges for service workers.
grant execute on function public.is_staff() to service_role;
grant execute on function public.app_role() to service_role;
