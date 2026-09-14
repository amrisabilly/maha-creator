-- Regencies are not seeded (see 0004) — the ~514-row BPS list was
-- deliberately left out rather than typed from memory. But decodeNik always
-- returns a real regency code for every successfully decoded NIK, so this FK
-- rejected the import of every buyer whose demographics DID decode — the
-- opposite of what should block an import. Drop it; regency_code is still
-- stored and still joins against regions once that list is loaded, it just
-- isn't enforced until then.
alter table people drop constraint if exists people_regency_code_fkey;
