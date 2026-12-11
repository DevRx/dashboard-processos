import type { SituacaoPericia } from "@/lib/domain/processo"

export type FichaCliente = {
  id: string
  nome: string
  cpf: string | null
  criadoEm: string
  observacoes: string | null
  /** Em claro: uso interno. A cifra vale no banco, não na tela. */
  senhaMeuInss: string | null
}

/**
 * Um item da fila é um requerimento. Quando o cliente foi cadastrado
 * com benefício mas ainda não tem processo aberto, `processoId` é
 * nulo — o item existe para ele não sumir da coluna.
 */
export type ItemFila = {
  id: string
  processoId: string | null
  beneficio: string
  status: string | null
  situacaoPericia: string | null
  /** Data da perícia do INSS (BPC do deficiente e auxílio-doença). */
  dataPericia: string | null
  protocoloInss: string | null
  /**
   * Data do protocolo: o dia em que o caso passou para o
   * Administrativo. Quem conclui ADM › Protocolo grava a do dia.
   */
  dataEntrada: string | null
  cliente: FichaCliente
}

/** O que a fila pode mudar na perícia de um item. */
export type PatchPericia = {
  situacaoPericia?: SituacaoPericia | null
  dataPericia?: string | null
}

/** Grava a perícia; devolve a mensagem de erro, ou null se deu certo. */
export type GravarPericia = (patch: PatchPericia) => Promise<string | null>

/** CPF chega do banco com ou sem máscara, e a coluna precisa alinhar. */
export function formatarCpf(cpf?: string | null) {
  if (!cpf) return null
  const digitos = cpf.replace(/\D/g, "")
  if (digitos.length !== 11) return cpf
  return digitos.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
}

export function formatarData(iso?: string | null) {
  if (!iso) return null
  return iso.slice(0, 10).split("-").reverse().join("/")
}

/** "2026-12-11" → "11/12/26": cabe no cartão estreito do quadro. */
export function formatarDataCurta(iso?: string | null) {
  if (!iso) return null
  const [a, m, d] = iso.slice(0, 10).split("-")
  return `${d}/${m}/${a.slice(2)}`
}

/** Hoje no fuso do escritório, como "AAAA-MM-DD". */
export function hojeIso() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
}
