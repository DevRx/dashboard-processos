-- ─────────────────────────────────────────────────────────
-- A tarefa aberta: Tese do Caso, comentários e histórico completo
-- (pedido do Zeca, 11/12/2026)
--
-- 1. Comentário no lugar da dúvida. A dúvida virava uma tarefa filha
--    no quadro; o comentário é da própria tarefa, sem subtarefa, e
--    pode ser editado ou excluído por quem escreveu. Excluir é marcar
--    (`excluido_em`): some da tela, mas o histórico guarda que houve.
--
-- 2. Tese do Caso: a parte pétrea. Nome, nascimento, CPF, senha do
--    INSS e a tese — só o Claude escreve, pelo conector. A equipe lê.
--    A senha vai cifrada pelo cofre (lib/seguranca/cofre.ts), como a
--    `clientes.senha_meu_inss`: nunca em claro no banco.
--
-- 3. `tarefas.link_drive`: o link da pasta do cliente no Drive.
--
-- 4. `atividades_tarefa`: tudo o que aconteceu com cada tarefa, com
--    quem fez e quando, numa visão só — para a tela do histórico e
--    para o relatório que vem depois (quem e que time fez mais na
--    semana ou no mês). Ela não guarda nada: lê o que já existe.
--    As mudanças de etapa já tinham autor e hora em
--    `tarefa_atribuicoes` (criada_por/fim_por); faltava juntar.
--
--    Uma ação pode virar mais de uma linha (mover = sair de uma etapa
--    e entrar em outra no mesmo instante). Para contar ações, conte
--    os pares distintos (tarefa_id, autor_id, em).
-- ─────────────────────────────────────────────────────────

-- Valor novo de enum não pode ser usado na mesma transação em que é
-- criado; nada abaixo usa estes valores literalmente.
alter type "EventoTarefaTipo" add value if not exists 'COMENTARIO';
alter type "EventoTarefaTipo" add value if not exists 'COMENTARIO_EDITADO';
alter type "EventoTarefaTipo" add value if not exists 'COMENTARIO_EXCLUIDO';
alter type "EventoTarefaTipo" add value if not exists 'TAREFA_EDITADA';
alter type "EventoTarefaTipo" add value if not exists 'TESE_REGISTRADA';

create table if not exists "comentarios_tarefa" (
  "id" uuid primary key default gen_random_uuid(),
  "tarefa_id" uuid not null references "tarefas"("id") on delete cascade,
  "autor_id" uuid references "users"("id") on delete set null,
  "texto" text not null,
  "criado_em" timestamptz not null default now(),
  "editado_em" timestamptz,
  "excluido_em" timestamptz,
  "excluido_por" uuid references "users"("id") on delete set null,
  constraint "comentarios_tarefa_texto" check (length(btrim("texto")) between 1 and 4000)
);

create index if not exists "comentarios_tarefa_tarefa_idx"
  on "comentarios_tarefa" ("tarefa_id", "criado_em")
  where "excluido_em" is null;

create table if not exists "teses_caso" (
  "tarefa_id" uuid primary key references "tarefas"("id") on delete cascade,
  "nome" text,
  "data_nascimento" date,
  "cpf" text,
  -- Cifrada (AES-256-GCM, lib/seguranca/cofre.ts). Nunca em claro.
  "senha_inss" text,
  "tese" text,
  "registrada_em" timestamptz not null default now(),
  "registrada_por" uuid references "users"("id") on delete set null,
  "atualizada_em" timestamptz not null default now(),
  "atualizada_por" uuid references "users"("id") on delete set null
);

alter table "tarefas" add column if not exists "link_drive" text;

create or replace view "atividades_tarefa" as
  select
    t."id" as "tarefa_id",
    t."user_id" as "autor_id",
    t."created_at" as "em",
    'CRIADA'::text as "tipo",
    null::"SetorTarefa" as "setor",
    null::text as "etapa",
    null::uuid as "responsavel_id",
    null::text as "texto",
    null::text as "status_de",
    null::text as "status_para"
  from "tarefas" t
  union all
  select a."tarefa_id", a."criada_por", a."criada_em", 'ENTROU',
         a."setor", a."etapa", a."responsavel_id", null, null, null
  from "tarefa_atribuicoes" a
  union all
  select a."tarefa_id", a."fim_por", a."fim_em", 'SAIU_' || a."fim_motivo",
         a."setor", a."etapa", a."responsavel_id", null, null, null
  from "tarefa_atribuicoes" a
  where a."fim_em" is not null
  union all
  select e."tarefa_id", e."autor_id", e."created_at", e."tipo"::text,
         null, null, null, e."texto", e."status_de"::text, e."status_para"::text
  from "eventos_tarefa" e;

-- Mesma regra das outras tabelas do fluxo: só o servidor (service
-- role) lê e escreve. Ninguém de fora chega nelas pela API pública —
-- a senha do INSS, cifrada ou não, não sai por ali.
alter table "comentarios_tarefa" enable row level security;
alter table "teses_caso" enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table "comentarios_tarefa" from anon;
    revoke all on table "teses_caso" from anon;
    revoke all on table "atividades_tarefa" from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on table "comentarios_tarefa" from authenticated;
    revoke all on table "teses_caso" from authenticated;
    revoke all on table "atividades_tarefa" from authenticated;
  end if;
end;
$$;
