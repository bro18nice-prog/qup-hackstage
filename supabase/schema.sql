-- Rulați în Supabase: SQL Editor -> New query -> Run.

create table if not exists public.votes (
  id bigint generated always as identity primary key,
  device_id text not null,
  artist_id text not null,
  song text not null,
  created_at timestamptz not null default now(),
  unique (device_id, artist_id, song)
);

-- Maximum 3 voturi per telefon și artist, verificat și în baza de date.
create or replace function public.limit_votes() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.votes where device_id = new.device_id and artist_id = new.artist_id) >= 3 then
    raise exception 'vote limit reached';
  end if;
  return new;
end $$;

drop trigger if exists votes_limit on public.votes;
create trigger votes_limit before insert on public.votes for each row execute function public.limit_votes();

-- Votul e anonim: oricine poate vota și vedea totalurile, nimeni nu poate modifica sau șterge.
alter table public.votes enable row level security;
drop policy if exists "anyone can vote" on public.votes;
create policy "anyone can vote" on public.votes for insert to anon with check (true);
drop policy if exists "anyone can read" on public.votes;
create policy "anyone can read" on public.votes for select to anon using (true);

-- Actualizări în timp real pentru dashboard și ecranul mare.
alter publication supabase_realtime add table public.votes;
