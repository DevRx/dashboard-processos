-- ─────────────────────────────────────────────────────────
-- Data da perícia no processo administrativo
--
-- Pedido do Zeca (11/12/2026), na tela Processos › Administrativo:
--
--   - BPC do deficiente: a perícia é agendada pelo próprio escritório
--     logo depois do protocolo, então todo BPC na fila tem uma data de
--     perícia — e é ela que o cartão mostra.
--   - Auxílio-doença: quando a etiqueta passa a "Perícia marcada", a
--     tela pede a data. A etiqueta diz que está marcada; a coluna diz
--     para quando.
--
-- Só data, sem hora: é o que se olha na fila. A hora, quando importa
-- (avisar o cliente), vive na tarefa da agenda.
--
-- Nulo = ainda não informada. Coluna nova e opcional: as telas que não
-- a conhecem continuam funcionando, e a fila administrativa sabe
-- trabalhar sem ela enquanto esta migration não roda (ver
-- app/api/administrativo/route.ts).
-- ─────────────────────────────────────────────────────────

alter table "processos"
  add column if not exists "data_pericia" date;

-- Esparso como a etiqueta: só os processos com perícia têm data.
create index if not exists "idx_processos_data_pericia"
  on "processos"("data_pericia") where "data_pericia" is not null;

notify pgrst, 'reload schema';
