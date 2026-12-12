-- QUP pe Supabase: același lucru ca server/server.mjs, dar în baza de date (contractul din shared/contract.md).
-- Rulați în Supabase: SQL Editor -> New query -> lipiți tot fișierul -> Run. Se poate rula de mai multe ori.
-- Tabelele sunt închise (RLS fără reguli): paginile ajung la date doar prin funcțiile de mai jos.
-- Votul pentru DJ (înainte de set) + golden ticket la artiștii parteneri. După orice schimbare: rulați din nou tot fișierul.
-- Cheia de admin (pentru runda de vot și agent) o vedeți cu:  select admin_key from public.qup_secret;

create extension if not exists pgcrypto with schema extensions;

-- ---------- tabele ----------
create table if not exists public.qup_secret (
  id int primary key default 1 check (id = 1),
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  admin_key text not null default encode(extensions.gen_random_bytes(4), 'hex')
);
insert into public.qup_secret (id) values (1) on conflict (id) do nothing;

create table if not exists public.qup_round (id int primary key default 1 check (id = 1), state jsonb);
create table if not exists public.qup_votes (
  vote_id text primary key,
  round text not null,
  option text not null,
  device text not null,
  ip text,
  cast_at bigint,
  at bigint not null,
  sim boolean not null default false,
  unique (round, device)
);
create index if not exists qup_votes_round on public.qup_votes (round, option);
create table if not exists public.qup_kv (k text primary key, v jsonb, t bigint);  -- 'agent', 'cozi'
create table if not exists public.qup_decisions (
  seq bigint generated always as identity primary key,
  id text unique not null, decizie text not null, motiv text, la bigint not null
);
create table if not exists public.qup_events (
  id bigint generated always as identity primary key,
  zona text, ora timestamptz not null, tip text not null, valoare double precision, sursa text
);
create index if not exists qup_events_tip_ora on public.qup_events (tip, ora);

alter table public.qup_secret enable row level security;
alter table public.qup_round enable row level security;
alter table public.qup_votes enable row level security;
alter table public.qup_kv enable row level security;
alter table public.qup_decisions enable row level security;
alter table public.qup_events enable row level security;

-- ---------- ajutoare (nu se apelează din pagini) ----------
create or replace function public.qup_now() returns bigint language sql stable as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint
$$;

create or replace function public.qup_sign(msg text) returns text
language sql stable security definer set search_path = public, extensions as $$
  select encode(extensions.hmac(msg, (select secret from public.qup_secret where id = 1), 'sha256'), 'hex')
$$;

create or replace function public.qup_admin_ok(p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_key, '') <> '' and p_key = (select admin_key from public.qup_secret where id = 1)
$$;

create or replace function public.qup_zone(z text) returns text language sql immutable as $$
  select coalesce(nullif(left(regexp_replace(coalesce(z, ''), '[^a-zA-Z0-9_-]', '', 'g'), 20), ''), 'sala')
$$;

create or replace function public.qup_ticket_valid(b text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare z text := split_part(coalesce(b, ''), '.', 1); t text := split_part(coalesce(b, ''), '.', 2); s text := split_part(coalesce(b, ''), '.', 3);
begin
  if z = '' or t !~ '^\d{10,16}$' or s = '' then return false; end if;
  if public.qup_now() - t::bigint > 3 * 3600000 then return false; end if;
  return s = left(public.qup_sign('bilet|' || z || '|' || t), 24);
end $$;

-- ---------- funcțiile pe care le apelează paginile ----------
create or replace function public.qup_time() returns jsonb language sql stable as $$
  select jsonb_build_object('now', public.qup_now())
$$;

-- Codul de pe ecranul de scenă: se schimbă la 30 s.
create or replace function public.qup_qr(p_zona text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare z text := public.qup_zone(p_zona); w bigint := floor(public.qup_now() / 30000);
begin
  return jsonb_build_object('cod', left(public.qup_sign('qr|' || z || '|' || w), 10), 'schimbaLa', (w + 1) * 30000);
end $$;

-- Biletul de sală: dat doar pentru un cod de pe ecran din ultimele 90 s; ține 3 ore.
create or replace function public.qup_ticket(p_zona text, p_cod text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare z text := public.qup_zone(p_zona); w bigint := floor(public.qup_now() / 30000); k int; t bigint := public.qup_now();
begin
  for k in 0..2 loop
    if coalesce(p_cod, '') = left(public.qup_sign('qr|' || z || '|' || (w - k)), 10) then
      return jsonb_build_object('ok', true, 'bilet', z || '.' || t || '.' || left(public.qup_sign('bilet|' || z || '|' || t), 24));
    end if;
  end loop;
  return jsonb_build_object('ok', false, 'error', 'Codul a expirat. Scanează din nou codul de pe ecran.');
end $$;

create or replace function public.qup_results() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s jsonb; c jsonb; tot bigint; win text;
begin
  select state into s from public.qup_round where id = 1;
  if s is null then return jsonb_build_object('state', null, 'counts', '{}'::jsonb, 'total', 0); end if;
  select coalesce(jsonb_object_agg(o.opt, coalesce(x.n, 0)), '{}'::jsonb), coalesce(sum(x.n), 0)
    into c, tot
    from jsonb_array_elements_text(s->'options') with ordinality as o(opt, i)
    left join (select option, count(*) n from public.qup_votes where round = s->>'id' group by option) x on x.option = o.opt;
  if s->>'phase' = 'inchis' then
    select o.opt into win from jsonb_array_elements_text(s->'options') with ordinality as o(opt, i)
      left join (select option, count(*) n from public.qup_votes where round = s->>'id' group by option) x on x.option = o.opt
      order by coalesce(x.n, 0) desc, o.i limit 1;  -- la egalitate, ordinea din lista DJ-ului
  end if;
  return jsonb_build_object('state', s, 'counts', c, 'total', tot) || case when win is null then '{}'::jsonb else jsonb_build_object('winner', win) end;
end $$;

create or replace function public.qup_vote(p_vot jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  s jsonb; now_ms bigint := public.qup_now(); ends bigint; dev text; v_ip text;
  vid text := p_vot->>'voteId';
begin
  if coalesce(length(vid), 0) not between 1 and 80 then return jsonb_build_object('ok', false, 'error', 'Vot greșit.'); end if;
  if exists (select 1 from public.qup_votes where vote_id = vid) then return jsonb_build_object('ok', true); end if;  -- același vot retrimis
  select state into s from public.qup_round where id = 1;
  if s is null or (p_vot->>'round') is distinct from (s->>'id') then return jsonb_build_object('ok', false, 'error', 'Runda s-a schimbat.'); end if;
  if not ((s->'options') ? coalesce(p_vot->>'option', '')) then return jsonb_build_object('ok', false, 'error', 'Opțiune necunoscută.'); end if;
  if not public.qup_ticket_valid(p_vot->>'ticket') then return jsonb_build_object('ok', false, 'error', 'Scanează codul de pe ecran ca să votezi.'); end if;
  if s->>'startedAt' is null or now_ms < (s->>'startedAt')::bigint then return jsonb_build_object('ok', false, 'error', 'Votul nu începuse.'); end if;
  ends := nullif(s->>'endsAt', '')::bigint;  -- gol cât timp votul pentru DJ e deschis
  -- Ora votului e a serverului; doar un vot întârziat (fără semnal) se judecă după ora lui.
  if ends is not null and now_ms > ends + 2000 and (now_ms > ends + 120000 or coalesce((p_vot->>'castAt')::numeric, 9e18) > ends + 1000) then
    return jsonb_build_object('ok', false, 'error', 'Votul s-a închis.');
  end if;
  dev := left(coalesce(p_vot->>'device', ''), 80);
  if dev = '' or exists (select 1 from public.qup_votes where round = s->>'id' and device = dev) then return jsonb_build_object('ok', false, 'error', 'Ai votat deja.'); end if;
  v_ip := left(split_part(coalesce(current_setting('request.headers', true)::jsonb->>'x-forwarded-for', ''), ',', 1), 64);
  if v_ip <> '' and (select count(*) from public.qup_votes q where q.round = s->>'id' and q.ip = v_ip) >= 30 then
    return jsonb_build_object('ok', false, 'error', 'Prea multe voturi din aceeași rețea.');
  end if;
  begin
    insert into public.qup_votes (vote_id, round, option, device, ip, cast_at, at)
      values (vid, s->>'id', p_vot->>'option', dev, v_ip, nullif(p_vot->>'castAt', '')::numeric::bigint, now_ms);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'Ai votat deja.');
  end;
  return jsonb_build_object('ok', true);
end $$;

-- Comenzile rundei (panoul DJ-ului): pregătește (10–20 piese), pornește (vot deschis până la start),
-- oprește (începe setul; la partener se trage golden ticket-ul), norocos (trage din nou), simulează, reset.
create or replace function public.qup_admin(p_key text, p_actiune text, p_date jsonb default '{}'::jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  s jsonb; now_ms bigint := public.qup_now(); sec int; opts jsonb; n int; i int; v_k int; r float8; sumw float8; nopt int; v_id text;
begin
  if not public.qup_admin_ok(p_key) then return jsonb_build_object('ok', false, 'error', 'Cheia de admin lipsește sau e greșită.'); end if;
  p_date := coalesce(p_date, '{}'::jsonb);
  select q.state into s from public.qup_round q where q.id = 1 for update;
  if p_actiune = 'pregateste' then
    opts := p_date->'options';
    if jsonb_typeof(opts) is distinct from 'array' then opts := '[]'::jsonb; end if;
    -- Fără goluri și fără dubluri, în ordinea DJ-ului.
    select coalesce(jsonb_agg(t.x order by t.i), '[]'::jsonb) into opts from (
      select distinct on (left(btrim(e.x), 80)) left(btrim(e.x), 80) as x, e.i
        from jsonb_array_elements_text(opts) with ordinality as e(x, i)
        where btrim(e.x) <> '' order by left(btrim(e.x), 80), e.i) t;
    if jsonb_array_length(opts) not between 2 and 20 then
      return jsonb_build_object('ok', false, 'error', 'Alege între 2 și 20 de piese.');
    end if;
    s := jsonb_build_object(
      'id', gen_random_uuid()::text, 'kind', 'dj',
      'artist', left(coalesce(p_date->>'artist', ''), 80), 'artistId', left(coalesce(p_date->>'artistId', ''), 20),
      'partener', coalesce(p_date->'partener' = 'true'::jsonb, false),
      'options', opts, 'phase', 'pregatit');
    delete from public.qup_kv where k = 'lucky';
  elsif p_actiune = 'reset' then
    delete from public.qup_votes where true;
    delete from public.qup_kv where k = 'lucky';
    s := null;
  elsif s is null then
    return jsonb_build_object('ok', false, 'error', 'Nu e nicio rundă pregătită.');
  elsif p_actiune = 'porneste' then
    if s->>'phase' is distinct from 'pregatit' then return jsonb_build_object('ok', false, 'error', 'Votul a fost deja deschis. Pregătește o listă nouă.'); end if;
    s := s || jsonb_build_object('phase', 'vot', 'startedAt', now_ms, 'endsAt', null);
  elsif p_actiune in ('opreste', 'norocos') then
    if p_actiune = 'opreste' then
      if s->>'phase' is distinct from 'vot' then return jsonb_build_object('ok', false, 'error', 'Votul nu e deschis.'); end if;
      s := s || jsonb_build_object('phase', 'inchis', 'endsAt', now_ms);
      -- Salvăm faza înainte de tragere, ca qup_results() să vadă piesa de pe primul loc.
      insert into public.qup_round (id, state) values (1, s) on conflict (id) do update set state = excluded.state;
    else
      if not coalesce((s->>'partener')::boolean, false) then return jsonb_build_object('ok', false, 'error', 'Golden ticket doar la artiștii parteneri.'); end if;
      if s->>'phase' is distinct from 'inchis' then return jsonb_build_object('ok', false, 'error', 'Golden ticket-ul se trage după ce începe setul.'); end if;
    end if;
    if coalesce((s->>'partener')::boolean, false) then
      -- Golden ticket: un om care a votat de pe telefon (nu simulat), de preferat dintre cei care au ales piesa de pe primul loc.
      -- Codul e public (pe ecranul mare); cine e ales știe doar telefonul lui (qup_lucky_me).
      select q.device into v_id from public.qup_votes q
        where q.round = s->>'id' and not q.sim
        order by (q.option = coalesce((public.qup_results())->>'winner', '')) desc, random() limit 1;
      if v_id is not null then
        sec := 1000 + floor(random() * 9000)::int;
        insert into public.qup_kv (k, v, t) values ('lucky', jsonb_build_object('round', s->>'id', 'device', v_id, 'code', sec::text), now_ms)
          on conflict (k) do update set v = excluded.v, t = excluded.t;
        s := s || jsonb_build_object('lucky', jsonb_build_object('code', sec::text, 'at', now_ms));
      elsif p_actiune = 'norocos' then
        return jsonb_build_object('ok', false, 'error', 'Nimeni n-a votat încă de pe telefon.');
      end if;
    end if;
  elsif p_actiune = 'simuleaza' then
    if s->>'phase' is distinct from 'vot' then return jsonb_build_object('ok', false, 'error', 'Votul nu e deschis.'); end if;
    n := least(5000, greatest(1, coalesce(nullif(p_date->>'n', '')::numeric::int, 200)));
    nopt := jsonb_array_length(s->'options');
    select sum(1.0 / (g + 1.4)) into sumw from generate_series(0, nopt - 1) g;
    for i in 1..n loop
      r := random() * sumw; v_k := 0;
      while v_k < nopt - 1 and r > 1.0 / (v_k + 1.4) loop r := r - 1.0 / (v_k + 1.4); v_k := v_k + 1; end loop;
      v_id := gen_random_uuid()::text;
      insert into public.qup_votes (vote_id, round, option, device, at, sim) values (v_id, s->>'id', s->'options'->>v_k, 'sim-' || v_id, now_ms, true);
    end loop;
  else
    return jsonb_build_object('ok', false, 'error', 'Comandă necunoscută.');
  end if;
  insert into public.qup_round (id, state) values (1, s) on conflict (id) do update set state = excluded.state;
  return jsonb_build_object('ok', true, 'state', s);
end $$;

-- Agentul: panoul (cu cheia) publică starea; telefonul juratului o citește și trimite decizia; panoul o preia.
create or replace function public.qup_agent_put(p_key text, p_snap jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.qup_admin_ok(p_key) then return jsonb_build_object('ok', false, 'error', 'Cheia de admin lipsește sau e greșită.'); end if;
  insert into public.qup_kv (k, v, t) values ('agent', p_snap, public.qup_now()) on conflict (k) do update set v = excluded.v, t = excluded.t;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.qup_agent_get() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('snap', (select v from public.qup_kv where k = 'agent'))
$$;

create or replace function public.qup_decide(p_id text, p_decizie text, p_motiv text default '') returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare snap jsonb;
begin
  if p_decizie not in ('aprob', 'refuz') or coalesce(p_id, '') = '' then return jsonb_build_object('ok', false, 'error', 'Decizie greșită.'); end if;
  select v into snap from public.qup_kv where k = 'agent';
  if not exists (select 1 from jsonb_array_elements(coalesce(snap->'proposals', '[]'::jsonb)) x where x->>'id' = p_id and x->>'status' = 'asteapta') then
    return jsonb_build_object('ok', false, 'error', 'Propunerea nu mai așteaptă.');
  end if;
  insert into public.qup_decisions (id, decizie, motiv, la) values (left(p_id, 80), p_decizie, left(coalesce(p_motiv, ''), 120), public.qup_now()) on conflict (id) do nothing;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.qup_decisions_after(p_dupa bigint default 0) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'decizii', coalesce((select jsonb_agg(jsonb_build_object('seq', seq, 'id', id, 'decizie', decizie, 'motiv', motiv, 'la', la) order by seq) from public.qup_decisions where seq > coalesce(p_dupa, 0)), '[]'::jsonb),
    'ultim', coalesce((select max(seq) from public.qup_decisions), 0))
$$;

-- Cozile pentru ecranele de zonă.
create or replace function public.qup_cozi_put(p_key text, p_snap jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.qup_admin_ok(p_key) then return jsonb_build_object('ok', false); end if;
  insert into public.qup_kv (k, v, t) values ('cozi', p_snap, public.qup_now()) on conflict (k) do update set v = excluded.v, t = excluded.t;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.qup_cozi_get() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('snap', (select v from public.qup_kv where k = 'cozi'))
$$;

-- Evenimentele (energia sălii de la energometru, care poate fi pe alt laptop).
create or replace function public.qup_events_add(p_list jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  if jsonb_typeof(p_list) is distinct from 'array' then p_list := jsonb_build_array(p_list); end if;
  insert into public.qup_events (zona, ora, tip, valoare, sursa)
    select public.qup_zone(e->>'zona'), coalesce((e->>'ora')::timestamptz, now()), left(e->>'tip', 30),
           case when jsonb_typeof(e->'valoare') = 'number' then (e->>'valoare')::float8 end,
           case when e->>'sursa' = 'real' then 'real' else 'simulat' end
    from (select e from jsonb_array_elements(p_list) e limit 200) x
    where jsonb_typeof(e->'tip') = 'string';
  delete from public.qup_events where ora < now() - interval '2 hours';
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.qup_energie() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('evenimente', coalesce((select jsonb_agg(jsonb_build_object('zona', zona, 'ora', ora, 'tip', tip, 'valoare', valoare, 'sursa', sursa) order by ora)
    from public.qup_events where tip = 'energie' and ora >= now() - interval '10 minutes'), '[]'::jsonb))
$$;

-- Golden ticket: telefonul întreabă „eu sunt?” cu codul lui aleator; răspunsul e doar pentru el.
create or replace function public.qup_lucky_me(p_device text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when l.v->>'device' = p_device and l.v->>'round' = (select state->>'id' from public.qup_round where id = 1)
    then jsonb_build_object('ok', true, 'code', l.v->>'code') else jsonb_build_object('ok', false) end
  from (select (select v from public.qup_kv where k = 'lucky') as v) l
$$;

-- Înainte de pitch: cheia e bună? și resetarea completă a demo-ului (runda, voturile, agentul, cozile, golden ticket, energia).
create or replace function public.qup_admin_check(p_key text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', public.qup_admin_ok(p_key))
$$;

create or replace function public.qup_reset_demo(p_key text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.qup_admin_ok(p_key) then return jsonb_build_object('ok', false, 'error', 'Cheia de admin lipsește sau e greșită.'); end if;
  delete from public.qup_votes where true;
  update public.qup_round set state = null where id = 1;
  delete from public.qup_kv where k in ('agent', 'cozi', 'lucky');
  delete from public.qup_decisions where true;
  delete from public.qup_events where true;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- cine poate apela ce ----------
revoke all on function public.qup_sign(text), public.qup_admin_ok(text), public.qup_ticket_valid(text) from public, anon, authenticated;
grant execute on function public.qup_time(), public.qup_qr(text), public.qup_ticket(text, text), public.qup_results(), public.qup_vote(jsonb),
  public.qup_admin(text, text, jsonb), public.qup_agent_put(text, jsonb), public.qup_agent_get(), public.qup_decide(text, text, text),
  public.qup_decisions_after(bigint), public.qup_lucky_me(text), public.qup_admin_check(text), public.qup_reset_demo(text), public.qup_cozi_put(text, jsonb), public.qup_cozi_get(), public.qup_events_add(jsonb), public.qup_energie()
  to anon, authenticated;
