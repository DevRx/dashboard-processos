// ─────────────────────────────────────────────────────────
// Domínio: etiqueta de perícia
//
// O `ProcessoStatus` descreve o processo inteiro e serve para todos os
// benefícios. No auxílio por incapacidade, porém, a pergunta diária é
// outra e mais curta: "já marcou? já foi? tem que pedir prorrogação?".
// Uma etiqueta separada responde isso sem sequestrar o status geral.
// ─────────────────────────────────────────────────────────

export const SITUACOES_PERICIA = [
  "MARCAR_PERICIA",
  "PERICIA_MARCADA",
  "PRORROGACAO",
] as const

export type SituacaoPericia = (typeof SITUACOES_PERICIA)[number]

export const PERICIA_LABEL: Record<SituacaoPericia, string> = {
  MARCAR_PERICIA: "Marcar perícia",
  PERICIA_MARCADA: "Perícia marcada",
  PRORROGACAO: "Prorrogação",
}

export function isSituacaoPericia(valor?: string | null): valor is SituacaoPericia {
  return SITUACOES_PERICIA.includes(valor as SituacaoPericia)
}

/**
 * A coluna `processos.data_pericia` ainda não existe no banco (falta
 * rodar a migration 20261211210000_data_pericia.sql).
 *
 * O PostgREST não ignora coluna desconhecida: um `select` que a nomeia
 * falha inteiro (42703) e um `update` é recusado (PGRST204). Quem lê a
 * coluna precisa saber reconhecer isso para tentar de novo sem ela —
 * senão a fila do Administrativo inteira cai por causa de uma data.
 */
export function faltaColunaDataPericia(
  erro?: { code?: string | null; message?: string | null } | null
): boolean {
  if (!erro) return false
  if (erro.code === "42703" || erro.code === "PGRST204") {
    return /data_pericia/.test(erro.message ?? "") || !erro.message
  }
  return /data_pericia/.test(erro.message ?? "") && /does not exist|could not find|não existe/i.test(erro.message ?? "")
}

export const MENSAGEM_SEM_DATA_PERICIA =
  "A data da perícia ainda não está ligada no banco: falta rodar a migration 20261211210000_data_pericia.sql no Supabase."

/**
 * Enquanto ninguém etiquetou o processo à mão, a etiqueta é deduzida
 * do status. Um auxílio-doença sem etiqueta nenhuma na fila seria pior
 * que uma dedução: a tela existe para dizer o que fazer em seguida.
 */
export function periciaSugerida(status: string): SituacaoPericia {
  if (status === "PERICIA_MARCADA") return "PERICIA_MARCADA"
  if (status === "PERICIA_CONCLUIDA" || status === "BENEFICIO_CONCEDIDO") {
    return "PRORROGACAO"
  }
  return "MARCAR_PERICIA"
}
