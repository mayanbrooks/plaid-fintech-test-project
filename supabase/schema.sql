create table public.bank_connections (
  user_id uuid primary key references auth.users on delete cascade,
  item_id text unique not null,
  encrypted_token text not null,
  cursor text,
  history_ready boolean not null default false
);

create table public.transactions (
  user_id uuid not null references public.bank_connections on delete cascade,
  id text not null,
  date date not null,
  name text not null,
  cents bigint not null,
  category text not null,
  currency text,
  pending boolean not null,
  primary key (user_id, id)
);
create index transactions_user_date on public.transactions (user_id, date);

alter table public.bank_connections enable row level security;
alter table public.transactions enable row level security;
revoke all on public.bank_connections, public.transactions from anon, authenticated;
grant select, insert, update, delete on public.bank_connections, public.transactions to service_role;

create function public.apply_transaction_sync(
  owner uuid, item text, old_cursor text, new_cursor text, ready boolean,
  changed jsonb, removed text[]
) returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.bank_connections
  set cursor = new_cursor, history_ready = history_ready or ready
  where user_id = owner and item_id = item and cursor is not distinct from old_cursor;
  if not found then return false; end if;

  delete from public.transactions where user_id = owner and id = any(removed);
  insert into public.transactions (user_id, id, date, name, cents, category, currency, pending)
  select owner, entry.id, entry.date, entry.name, entry.cents, entry.category, entry.currency, entry.pending
  from jsonb_to_recordset(changed) as entry(
    id text, date date, name text, cents bigint, category text, currency text, pending boolean
  )
  on conflict (user_id, id) do update set
    date = excluded.date, name = excluded.name, cents = excluded.cents,
    category = excluded.category, currency = excluded.currency, pending = excluded.pending;
  return true;
end;
$$;
revoke all on function public.apply_transaction_sync(uuid, text, text, text, boolean, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.apply_transaction_sync(uuid, text, text, text, boolean, jsonb, text[]) to service_role;
