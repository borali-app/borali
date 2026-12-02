-- Esquema base da agenda pública (vocabulário do GLOSSARY.md).
create table public.cidade (
  id bigint generated always as identity primary key,
  slug text not null unique,
  nome text not null,
  fuso_horario text not null
);

create table public.regiao (
  id bigint generated always as identity primary key,
  cidade_id bigint not null references public.cidade (id),
  nome text not null,
  unique (cidade_id, nome)
);

create table public.local (
  id bigint generated always as identity primary key,
  cidade_id bigint not null references public.cidade (id),
  regiao_id bigint references public.regiao (id),
  nome text not null,
  endereco text,
  municipio text not null,
  latitude double precision,
  longitude double precision
);

create table public.categoria (
  id bigint generated always as identity primary key,
  nome text not null unique
);

create table public.formato (
  id bigint generated always as identity primary key,
  nome text not null unique
);

create type public.status_do_evento as enum ('confirmado', 'adiado', 'cancelado');

create table public.evento (
  id bigint generated always as identity primary key,
  cidade_id bigint not null references public.cidade (id),
  formato_id bigint not null references public.formato (id),
  titulo text not null,
  descricao text not null default '',
  imagem_url text,
  status public.status_do_evento not null default 'confirmado'
);

create table public.evento_categoria (
  evento_id bigint not null references public.evento (id) on delete cascade,
  categoria_id bigint not null references public.categoria (id),
  primary key (evento_id, categoria_id)
);

-- Sessão com Local confirmado ou, quando o mapa não acha, local em texto livre.
create table public.sessao (
  id bigint generated always as identity primary key,
  evento_id bigint not null references public.evento (id) on delete cascade,
  inicio timestamptz not null,
  fim timestamptz,
  local_id bigint references public.local (id),
  local_texto text,
  check (local_id is not null or local_texto is not null),
  check (fim is null or fim >= inicio)
);

create index sessao_inicio_idx on public.sessao (inicio);
create index sessao_evento_id_idx on public.sessao (evento_id);

alter table public.cidade enable row level security;
alter table public.regiao enable row level security;
alter table public.local enable row level security;
alter table public.categoria enable row level security;
alter table public.formato enable row level security;
alter table public.evento enable row level security;
alter table public.evento_categoria enable row level security;
alter table public.sessao enable row level security;

grant select, insert, update, delete on
  public.cidade, public.regiao, public.local, public.categoria, public.formato,
  public.evento, public.evento_categoria, public.sessao
to service_role;

insert into public.cidade (slug, nome, fuso_horario)
values ('natal', 'Natal', 'America/Fortaleza');

insert into public.regiao (cidade_id, nome)
select cidade.id, regiao.nome
from public.cidade,
  unnest(array[
    'Zona Norte', 'Zona Sul', 'Zona Leste', 'Zona Oeste',
    'Parnamirim', 'São Gonçalo do Amarante', 'Macaíba', 'Extremoz'
  ]) as regiao (nome)
where cidade.slug = 'natal';

insert into public.categoria (nome)
select unnest(array[
  'Música', 'Teatro', 'Dança', 'Comédia', 'Circo', 'Artes plásticas', 'Fotografia', 'Desenho',
  'HQ', 'Audiovisual/Cinema', 'Literatura', 'Artesanato', 'Gastronomia', 'Games',
  'Tecnologias digitais', 'Cultura Black', 'Indígena e quilombola', 'Manifestação religiosa',
  'Carnaval', 'Museus e galerias', 'Educação', 'Empreendedorismo', 'Agricultura familiar'
]);

insert into public.formato (nome)
select unnest(array[
  'Show', 'Festival', 'Feira', 'Exposição', 'Festa', 'Sarau', 'Oficina', 'Congresso/Seminário', 'Outro'
]);
