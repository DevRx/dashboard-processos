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

// ── CPF e senha que já vinham no texto da tarefa ──────────
//
// Enquanto o Claude não grava a Tese de cada caso, o CPF e a senha do
// INSS estão no texto que veio do TickTick, numa linha "CPF: …" e outra
// "SENHA: …" (é assim em quase todas: 137 e 143 das tarefas abertas em
// 11/12/2026). O Zeca pediu que subam para a Tese, onde há o copiar, e
// saiam dos relatos (11/12/2026). Só se lê linha inteira com rótulo:
// "o número do CPF ficou no RG" ou "senha alterada" não viram dado.

/** "CPF: 123.456.789-09", "- CPF 12345678909". */
const LINHA_CPF = /^[^\p{L}\p{N}]{0,3}cpf\s*[:=–-]?\s*(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\s*[.;,]?\s*$/iu
/** "SENHA: Abc12345@", "Senha do Meu INSS - Abc12345@", "senha gov.br: …". */
const LINHA_SENHA =
  /^[^\p{L}\p{N}]{0,3}senha(?:\s+(?:d[oa]\s+)?(?:meu\s+)?(?:inss|gov(?:\.br)?))?\s*[:=–-]\s*(\S{4,})\s*$/iu

export type DadosDoTexto = {
  cpf: string | null
  senhaInss: string | null
  /** O texto sem as linhas que subiram para a Tese. */
  relatos: string
}

/**
 * Tira do texto da tarefa a primeira linha de CPF e a primeira de senha.
 * Se a Tese já tem um valor diferente para o campo, a linha fica nos
 * relatos: o que o Claude gravou vale, e o texto não some sem aviso.
 */
export function dadosDoTexto(
  texto: string,
  naTese?: { cpf?: string | null; senhaInss?: string | null } | null
): DadosDoTexto {
  let cpf: string | null = null
  let senhaInss: string | null = null
  const ficam: string[] = []

  for (const linha of texto.split("\n")) {
    if (!cpf) {
      const achado = cpfDigitos(LINHA_CPF.exec(linha)?.[1])
      if (achado) {
        cpf = achado
        if (!naTese?.cpf || naTese.cpf === achado) continue
      }
    }
    if (!senhaInss) {
      const achada = LINHA_SENHA.exec(linha)?.[1] ?? null
      if (achada && /[\p{L}\p{N}]/u.test(achada)) {
        senhaInss = achada
        if (!naTese?.senhaInss || naTese.senhaInss === achada) continue
      }
    }
    ficam.push(linha)
  }

  return { cpf, senhaInss, relatos: ficam.join("\n").replace(/\n{3,}/g, "\n\n").trim() }
}
