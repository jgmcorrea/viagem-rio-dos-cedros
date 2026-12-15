-- Sistema da viagem de fim de ano (Rio dos Cedros, 28/12/2026 a 03/01/2027)
-- Tudo com prefixo vg_. Não mexe em nenhuma outra tabela do projeto.
-- RLS ligado e sem políticas: só a chave secreta (usada pelo Worker) lê e grava.

create table public.vg_pessoas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  casal text not null,
  ordem int not null default 0
);

create table public.vg_refeicoes (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  tipo text not null check (tipo in ('cafe', 'almoco', 'lanche', 'jantar', 'ceia')),
  cozinheiros uuid[] not null default '{}',
  observacoes text,
  ordem int not null default 0,
  alterado_por text,
  alterado_em timestamptz not null default now()
);

create table public.vg_pratos (
  id uuid primary key default gen_random_uuid(),
  refeicao_id uuid not null references public.vg_refeicoes(id) on delete cascade,
  nome text not null,
  observacoes text,
  alterado_por text,
  alterado_em timestamptz not null default now()
);

create table public.vg_itens (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  categoria text not null default 'outros'
    check (categoria in ('acougue', 'hortifruti', 'mercearia', 'bebidas', 'limpeza_casa', 'hobbit', 'outros')),
  unidade_padrao text not null default 'un',
  alterado_por text,
  alterado_em timestamptz not null default now()
);
create unique index vg_itens_nome_uq on public.vg_itens (lower(nome));

-- prato_id vazio = item avulso (carvão, gelo, ração...)
create table public.vg_ingredientes (
  id uuid primary key default gen_random_uuid(),
  prato_id uuid references public.vg_pratos(id) on delete cascade,
  item_id uuid not null references public.vg_itens(id) on delete cascade,
  quantidade numeric(10, 3) not null default 0,
  unidade text not null default 'un',
  observacao text,
  alterado_por text,
  alterado_em timestamptz not null default now()
);
create index vg_ingredientes_prato_idx on public.vg_ingredientes (prato_id);
create index vg_ingredientes_item_idx on public.vg_ingredientes (item_id);
create index vg_pratos_refeicao_idx on public.vg_pratos (refeicao_id);

create table public.vg_compras (
  item_id uuid primary key references public.vg_itens(id) on delete cascade,
  responsavel_id uuid references public.vg_pessoas(id) on delete set null,
  status text not null default 'a_comprar' check (status in ('a_comprar', 'comprado', 'levo_de_casa')),
  valor_pago numeric(10, 2),
  observacao text,
  alterado_por text,
  alterado_em timestamptz not null default now()
);

create table public.vg_casa (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  texto text not null default '',
  ordem int not null default 0,
  alterado_por text,
  alterado_em timestamptz not null default now()
);

-- Lista de compras: soma dos ingredientes por item e unidade, com quem compra
create view public.vg_lista_compras with (security_invoker = true) as
select
  i.id as item_id,
  i.nome,
  i.categoria,
  g.unidade,
  sum(g.quantidade) as quantidade,
  string_agg(distinct coalesce(pr.nome, 'avulso'), ', ') as usado_em,
  c.responsavel_id,
  pe.nome as responsavel,
  coalesce(c.status, 'a_comprar') as status,
  c.valor_pago,
  c.observacao,
  c.alterado_por,
  c.alterado_em
from public.vg_ingredientes g
join public.vg_itens i on i.id = g.item_id
left join public.vg_pratos pr on pr.id = g.prato_id
left join public.vg_compras c on c.item_id = i.id
left join public.vg_pessoas pe on pe.id = c.responsavel_id
group by i.id, i.nome, i.categoria, g.unidade, c.responsavel_id, pe.nome, c.status,
         c.valor_pago, c.observacao, c.alterado_por, c.alterado_em;

-- Acha um item pelo nome (sem diferença de maiúsculas) ou cria
create function public.vg_garantir_item(p_nome text, p_categoria text, p_unidade text)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.vg_itens where lower(nome) = lower(trim(p_nome));
  if v_id is null then
    insert into public.vg_itens (nome, categoria, unidade_padrao)
    values (trim(p_nome), coalesce(nullif(p_categoria, ''), 'outros'), coalesce(nullif(p_unidade, ''), 'un'))
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- Segurança: RLS ligado, sem políticas; nada para anon/authenticated
alter table public.vg_pessoas enable row level security;
alter table public.vg_refeicoes enable row level security;
alter table public.vg_pratos enable row level security;
alter table public.vg_itens enable row level security;
alter table public.vg_ingredientes enable row level security;
alter table public.vg_compras enable row level security;
alter table public.vg_casa enable row level security;

revoke all on public.vg_pessoas, public.vg_refeicoes, public.vg_pratos, public.vg_itens,
  public.vg_ingredientes, public.vg_compras, public.vg_casa, public.vg_lista_compras
  from anon, authenticated;
revoke execute on function public.vg_garantir_item(text, text, text) from public, anon, authenticated;
grant execute on function public.vg_garantir_item(text, text, text) to service_role;
