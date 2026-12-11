import "server-only"

import { z } from "zod"
import { supabase } from "@/lib/supabase/server"
import { idsDoEscritorio } from "@/lib/escritorio"
import {
  MENSAGEM_SEM_DATA_PERICIA,
  SITUACOES_PERICIA,
  faltaColunaDataPericia,
  type SituacaoPericia,
} from "@/lib/domain/processo"

/**
 * Perícia na fila do Administrativo: a etiqueta (auxílio-doença) e a
 * data (auxílio-doença e BPC do deficiente).
 *
 * As duas vêm juntas porque andam juntas: escolher "Perícia marcada"
 * na etiqueta é o momento em que a equipe tem a data na mão. Mandar
 * só uma delas também vale — o BPC não tem etiqueta, só a data.
 */
export const PericiaSchema = z
  .object({
    situacaoPericia: z.enum(SITUACOES_PERICIA).nullable().optional(),
    dataPericia: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data da perícia inválida")
      .nullable()
      .optional(),
  })
  .refine((v) => v.situacaoPericia !== undefined || v.dataPericia !== undefined, {
    message: "Informe a etiqueta ou a data da perícia",
  })

export type Pericia = z.infer<typeof PericiaSchema>

export type ResultadoPericia =
  | {
      ok: true
      processoId: string
      situacaoPericia: SituacaoPericia | null
      dataPericia: string | null
    }
  | { ok: false; status: number; erro: string }

/**
 * Os campos que o pedido muda. Voltar a "Marcar perícia" apaga a data:
 * a perícia que havia não vale mais, e uma data velha ao lado de
 * "marcar" diria o contrário da etiqueta.
 */
function camposDaPericia(p: Pericia): Record<string, string | null> {
  const campos: Record<string, string | null> = {}
  if (p.situacaoPericia !== undefined) campos.situacao_pericia = p.situacaoPericia
  if (p.situacaoPericia === "MARCAR_PERICIA" || p.situacaoPericia === null) {
    campos.data_pericia = null
  } else if (p.dataPericia !== undefined) {
    campos.data_pericia = p.dataPericia
  }
  return campos
}

type LinhaPericia = { id: string; situacao_pericia: string | null; data_pericia?: string | null }

function resultado(linha: LinhaPericia): ResultadoPericia {
  return {
    ok: true,
    processoId: linha.id,
    situacaoPericia: (linha.situacao_pericia as SituacaoPericia | null) ?? null,
    dataPericia: linha.data_pericia ?? null,
  }
}

/** Grava etiqueta e/ou data num processo do escritório. */
export async function gravarPericia(processoId: string, p: Pericia): Promise<ResultadoPericia> {
  const escritorio = await idsDoEscritorio()
  const campos = camposDaPericia(p)

  const { data, error } = await supabase
    .from("processos")
    .update(campos)
    .eq("id", processoId)
    .in("user_id", escritorio)
    .select("id, situacao_pericia, data_pericia")
    .maybeSingle()

  if (faltaColunaDataPericia(error)) {
    // Sem a coluna nova, a etiqueta ainda pode ser trocada — é o que a
    // tela fazia antes. Só a data fica para depois da migration.
    if (p.situacaoPericia === undefined || (p.dataPericia && p.situacaoPericia === "PERICIA_MARCADA")) {
      return { ok: false, status: 503, erro: MENSAGEM_SEM_DATA_PERICIA }
    }
    const { data: so, error: erroSo } = await supabase
      .from("processos")
      .update({ situacao_pericia: p.situacaoPericia })
      .eq("id", processoId)
      .in("user_id", escritorio)
      .select("id, situacao_pericia")
      .maybeSingle()
    if (erroSo || !so) return { ok: false, status: 404, erro: "Processo não encontrado" }
    return resultado(so as LinhaPericia)
  }

  if (error || !data) {
    if (error) console.error("Gravar perícia:", error.message)
    return { ok: false, status: 404, erro: "Processo não encontrado" }
  }

  return resultado(data as LinhaPericia)
}

/**
 * Perícia num cliente que ainda não tem requerimento aberto no
 * sistema — o cartão do Administrativo que só existe pelo benefício do
 * cadastro.
 *
 * Perícia marcada quer dizer que o requerimento foi protocolado: o
 * processo existe no INSS, só faltava existir aqui. Então ele nasce
 * agora, já com a perícia, no benefício que está na ficha.
 *
 * A data do protocolo fica em branco: ninguém disse quando foi, e
 * pôr a de hoje seria afirmar o que não se sabe. A equipe completa no
 * processo, se quiser.
 */
export async function gravarPericiaDoCliente(
  clienteId: string,
  userId: string,
  p: Pericia
): Promise<ResultadoPericia> {
  const escritorio = await idsDoEscritorio()

  const { data: cliente, error: erroCliente } = await supabase
    .from("clientes")
    .select("id, beneficio")
    .eq("id", clienteId)
    .in("user_id", escritorio)
    .maybeSingle()

  if (erroCliente || !cliente) return { ok: false, status: 404, erro: "Cliente não encontrado" }

  const beneficio = (cliente.beneficio as string | null)?.trim()
  if (!beneficio) {
    return {
      ok: false,
      status: 400,
      erro: "O cliente está sem benefício no cadastro. Diga qual é o benefício antes de marcar a perícia.",
    }
  }

  // Dois cliques seguidos (ou duas pessoas) não podem abrir dois
  // processos: se um requerimento administrativo apareceu desde que a
  // tela carregou, a perícia vai para ele.
  const { data: existentes } = await supabase
    .from("processos")
    .select("id, esfera, status, created_at")
    .eq("cliente_id", clienteId)
    .in("user_id", escritorio)
    .order("created_at", { ascending: false })

  const ativo = (existentes ?? []).find(
    (e) => (!e.esfera || e.esfera === "ADMINISTRATIVO") && !["CONCLUIDO", "ARQUIVADO"].includes(e.status as string)
  )
  if (ativo) return gravarPericia(ativo.id as string, p)

  const { data: novo, error } = await supabase
    .from("processos")
    .insert({
      user_id: userId,
      cliente_id: clienteId,
      beneficio,
      esfera: "ADMINISTRATIVO",
      // Protocolado e esperando o INSS: é o que uma perícia marcada diz.
      status: "AGUARDANDO_INSS",
      ...camposDaPericia(p),
    })
    .select("id, situacao_pericia, data_pericia")
    .single()

  if (faltaColunaDataPericia(error)) return { ok: false, status: 503, erro: MENSAGEM_SEM_DATA_PERICIA }
  if (error || !novo) {
    console.error("Abrir requerimento com perícia:", error?.message)
    return { ok: false, status: 500, erro: "Não foi possível abrir o requerimento do cliente." }
  }

  return resultado(novo as LinhaPericia)
}
