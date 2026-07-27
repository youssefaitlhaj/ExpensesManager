-- This file and src/domain/savings.parity.test.ts are two halves of one
-- contract: both assert against the SAME literal (remaining, pct) -> (save, fun)
-- table, computed by hand rather than derived from either implementation. If
-- you change the split formula in public.split_remaining, update the
-- assertions here AND the matching literals in that TypeScript file.
begin;
select plan(22);

-- save = round(remaining * pct / 100), fun = remaining - save.

select is(
  (public.split_remaining(400000, 60) ->> 'save_cents')::bigint, 240000::bigint,
  'save for remaining=400000 pct=60'
);
select is(
  (public.split_remaining(400000, 60) ->> 'fun_cents')::bigint, 160000::bigint,
  'fun for remaining=400000 pct=60'
);

select is(
  (public.split_remaining(300000, 60) ->> 'save_cents')::bigint, 180000::bigint,
  'save for remaining=300000 pct=60'
);
select is(
  (public.split_remaining(300000, 60) ->> 'fun_cents')::bigint, 120000::bigint,
  'fun for remaining=300000 pct=60'
);

select is(
  (public.split_remaining(100001, 33) ->> 'save_cents')::bigint, 33000::bigint,
  'save for remaining=100001 pct=33'
);
select is(
  (public.split_remaining(100001, 33) ->> 'fun_cents')::bigint, 67001::bigint,
  'fun for remaining=100001 pct=33'
);

select is(
  (public.split_remaining(1, 60) ->> 'save_cents')::bigint, 1::bigint,
  'save for remaining=1 pct=60'
);
select is(
  (public.split_remaining(1, 60) ->> 'fun_cents')::bigint, 0::bigint,
  'fun for remaining=1 pct=60'
);

select is(
  (public.split_remaining(1, 50) ->> 'save_cents')::bigint, 1::bigint,
  'save for remaining=1 pct=50'
);
select is(
  (public.split_remaining(1, 50) ->> 'fun_cents')::bigint, 0::bigint,
  'fun for remaining=1 pct=50'
);

select is(
  (public.split_remaining(99999, 1) ->> 'save_cents')::bigint, 1000::bigint,
  'save for remaining=99999 pct=1'
);
select is(
  (public.split_remaining(99999, 1) ->> 'fun_cents')::bigint, 98999::bigint,
  'fun for remaining=99999 pct=1'
);

select is(
  (public.split_remaining(99999, 99) ->> 'save_cents')::bigint, 98999::bigint,
  'save for remaining=99999 pct=99'
);
select is(
  (public.split_remaining(99999, 99) ->> 'fun_cents')::bigint, 1000::bigint,
  'fun for remaining=99999 pct=99'
);

select is(
  (public.split_remaining(7, 50) ->> 'save_cents')::bigint, 4::bigint,
  'save for remaining=7 pct=50'
);
select is(
  (public.split_remaining(7, 50) ->> 'fun_cents')::bigint, 3::bigint,
  'fun for remaining=7 pct=50'
);

select is(
  (public.split_remaining(3, 50) ->> 'save_cents')::bigint, 2::bigint,
  'save for remaining=3 pct=50'
);
select is(
  (public.split_remaining(3, 50) ->> 'fun_cents')::bigint, 1::bigint,
  'fun for remaining=3 pct=50'
);

select is(
  (public.split_remaining(500000, 0) ->> 'save_cents')::bigint, 0::bigint,
  'save for remaining=500000 pct=0'
);
select is(
  (public.split_remaining(500000, 0) ->> 'fun_cents')::bigint, 500000::bigint,
  'fun for remaining=500000 pct=0'
);

select is(
  (public.split_remaining(500000, 100) ->> 'save_cents')::bigint, 500000::bigint,
  'save for remaining=500000 pct=100'
);
select is(
  (public.split_remaining(500000, 100) ->> 'fun_cents')::bigint, 0::bigint,
  'fun for remaining=500000 pct=100'
);

select * from finish();
rollback;
