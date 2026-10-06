-- When tickets were on sale, kept apart from the days the event takes place
-- (operators were entering a 3-month sales window as the event's dates).
alter table public.events add column sales_start date, add column sales_end date;
alter table public.events add constraint events_sales_order
  check (sales_start is null or sales_end is null or sales_start <= sales_end);
alter table public.events add constraint events_sales_before_event
  check (sales_start is null or sales_start <= coalesce(end_date, event_date));
