-- O que cada um leva de casa (frigideira, batedeira, cooler...)
create table public.vg_levar (
  id uuid primary key default gen_random_uuid(),
  pessoa_id uuid not null references public.vg_pessoas(id) on delete cascade,
  item text not null check (char_length(item) between 1 and 200),
  separado boolean not null default false,
  alterado_por text,
  alterado_em timestamptz not null default now()
);

-- Mesmo esquema das outras: RLS ligado, sem políticas, só a chave secreta do Worker
alter table public.vg_levar enable row level security;
revoke all on public.vg_levar from anon, authenticated;
