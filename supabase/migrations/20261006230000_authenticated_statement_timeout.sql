-- A whole event's export is imported in one all-or-nothing request. Supabase
-- stops a signed-in user's request after 8 s, which a 10,000-ticket Yesplis
-- list can exceed even after the import was made bulk. Signed-in requests may
-- now run up to 60 s; anonymous ones keep their 3 s limit, and access rules
-- (RLS) are unchanged.
alter role authenticated set statement_timeout = '60s';
notify pgrst, 'reload config';
