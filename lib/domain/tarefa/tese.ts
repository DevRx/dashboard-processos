// ─────────────────────────────────────────────────────────
// Domínio: a Tese do Caso
//
// A parte pétrea da tarefa (pedido do Zeca, 11/12/2026): o que não
// muda ao longo do caso — nome, nascimento, CPF, a senha do INSS que o
// contrato pede para o cliente não trocar — e a tese. Só o Claude
// escreve, como já fazia no TickTick; a equipe lê.
//
// "Pétrea" vira regra assim: campo preenchido não é sobrescrito. Para
// corrigir um engano o Claude precisa pedir correção de propósito, e a
// correção fica no histórico como qualquer outra mudança.
// ─────────────────────────────────────────────────────────

export const CAMPOS_TESE = ["nome", "dataNascimento", "cpf", "senhaInss", "tese"] as const
export type CampoTese = (typeof CAMPOS_TESE)[number]

/** Como o campo aparece no histórico ("escreveu na Tese do Caso: nome e CPF"). */
export const CAMPO_TESE_LABEL: Record<CampoTese, string> = {
  nome: "nome",
  dataNascimento: "data de nascimento",
  cpf: "CPF",
  senhaInss: "senha do INSS",
  tese: "a tese",
}

/** A tese como a tela recebe: a senha já decifrada, só para quem está logado. */
export type TeseDoCaso = {
  nome: string | null
  /** AAAA-MM-DD */
  dataNascimento: string | null
  /** Só os 11 dígitos. */
  cpf: string | null
  senhaInss: string | null
  tese: string | null
  registradaEm: string
  atualizadaEm: string
}

export type CamposTese = Partial<Record<CampoTese, string | null>>

/**
 * O que gravar de um pedido do Claude. Vazio no pedido não apaga nada:
 * a tese só cresce. Campo que já tem valor diferente só muda com
 * `corrigir`; sem isso vai para `recusados`, e quem pediu fica sabendo.
 */
export function camposParaGravar(
  atual: CamposTese | null,
  pedido: CamposTese,
  corrigir: boolean
): { gravar: CampoTese[]; recusados: CampoTese[] } {
  const gravar: CampoTese[] = []
  const recusados: CampoTese[] = []
  for (const campo of CAMPOS_TESE) {
    const novo = pedido[campo]?.trim()
    if (!novo) continue
    const antes = atual?.[campo]?.trim() || null
    if (antes === novo) continue
    if (antes && !corrigir) recusados.push(campo)
    else gravar.push(campo)
  }
  return { gravar, recusados }
}

/** "nome, CPF e a tese" — a lista que completa a frase do histórico. */
export function listaDeCampos(campos: readonly CampoTese[]) {
  const nomes = campos.map((c) => CAMPO_TESE_LABEL[c])
  if (nomes.length <= 1) return nomes[0] ?? ""
  return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`
}

/** CPF só com dígitos, ou null se não tiver 11. */
export function cpfDigitos(cpf?: string | null): string | null {
  const d = (cpf ?? "").replace(/\D/g, "")
  return d.length === 11 ? d : null
}

/** dd/mm/aaaa ou AAAA-MM-DD → AAAA-MM-DD, ou null se a data não existe. */
export function dataISO(data?: string | null): string | null {
  const t = (data ?? "").trim()
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t)
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t)
  const partes = br ? [br[3], br[2], br[1]] : iso ? [iso[1], iso[2], iso[3]] : null
  if (!partes) return null
  const [a, m, d] = partes
  const dt = new Date(`${a}-${m}-${d}T12:00:00Z`)
  return dt.getUTCFullYear() === +a && dt.getUTCMonth() + 1 === +m && dt.getUTCDate() === +d ? `${a}-${m}-${d}` : null
}

/** Link do Drive aceito: só https, do Google Drive ou Docs. */
export function ehLinkDoDrive(link?: string | null): boolean {
  try {
    const u = new URL((link ?? "").trim())
    return u.protocol === "https:" && /(^|\.)((drive|docs)\.google\.com)$/.test(u.hostname)
  } catch {
    return false
  }
}

/** O primeiro link do Drive escrito no texto da tarefa (como vinha do TickTick). */
export function linkDoDriveNoTexto(texto?: string | null): string | null {
  const achados = (texto ?? "").match(/https:\/\/(?:drive|docs)\.google\.com\/[^\s)>\]"']+/g) ?? []
  return achados.find(ehLinkDoDrive) ?? null
}
