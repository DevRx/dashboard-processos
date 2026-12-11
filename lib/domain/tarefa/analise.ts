// ─────────────────────────────────────────────────────────
// Domínio: o parecer da análise inicial (Azul › Análise)
//
// Fluxo do Zeca de 11/12/2026: a Tayane cria a tarefa na Análise, à
// mão; com tudo no Drive, o Claude analisa o caso sozinho, como fazia no
// TickTick, deixa o parecer escrito na própria tarefa e a manda adiante
// — forte ou médio para Agendar vídeo, fraco para Lead fraco. De Lead
// fraco a Tayane, achando um caminho, leva à Revisão da análise (Zeca).
//
// O parecer mora no texto da tarefa (`descricao`), num bloco com começo
// e fim marcados. Assim ele aparece em todo lugar que já mostra o texto
// (painel da tarefa, conector, busca) sem coluna nova no banco, e o
// cartão lê dali o resultado para mostrar "caso forte".
//
// Gravar de novo (o cliente mandou documento novo) troca o bloco
// inteiro: nunca ficam dois pareceres na mesma tarefa.
// ─────────────────────────────────────────────────────────

export type ResultadoAnalise = "FORTE" | "MEDIO" | "FRACO"

export const RESULTADOS_ANALISE: ResultadoAnalise[] = ["FORTE", "MEDIO", "FRACO"]

/** Como o resultado se lê na tela: "caso forte". */
export const RESULTADO_ANALISE_LABEL: Record<ResultadoAnalise, string> = {
  FORTE: "forte",
  MEDIO: "médio",
  FRACO: "fraco",
}

/** Quantos tracinhos do medidor do cartão ficam cheios (de 3). */
export const FORCA_DA_ANALISE: Record<ResultadoAnalise, 1 | 2 | 3> = {
  FORTE: 3,
  MEDIO: 2,
  FRACO: 1,
}

export type Analise = {
  resultado: ResultadoAnalise
  /** Dia em que o parecer foi escrito, AAAA-MM-DD. */
  data: string
  parecer: string
}

const NO_TEXTO: Record<ResultadoAnalise, string> = { FORTE: "FORTE", MEDIO: "MÉDIO", FRACO: "FRACO" }

// [Análise do Claude — 11/12/2026] Caso FORTE
const CABECALHO = /^\[Análise do Claude — (\d{2})\/(\d{2})\/(\d{4})\] Caso (FORTE|M[ÉE]DIO|FRACO)[ \t]*$/m
const FIM = "[fim da análise]"

function resultadoDoTexto(palavra: string): ResultadoAnalise {
  if (palavra === "FORTE") return "FORTE"
  if (palavra === "FRACO") return "FRACO"
  return "MEDIO"
}

/** O parecer gravado na tarefa, ou `null` se o Claude ainda não analisou. */
export function analiseDaTarefa(descricao?: string | null): Analise | null {
  if (!descricao) return null
  const texto = descricao.replace(/\r\n?/g, "\n")
  const m = CABECALHO.exec(texto)
  if (!m) return null
  const [, dia, mes, ano, palavra] = m
  const depois = texto.slice(m.index + m[0].length)
  const fim = depois.indexOf(FIM)
  const parecer = (fim >= 0 ? depois.slice(0, fim) : depois).trim()
  return { resultado: resultadoDoTexto(palavra), data: `${ano}-${mes}-${dia}`, parecer }
}

/** O texto da tarefa sem o bloco do parecer (o que a equipe escreveu). */
export function semAnalise(descricao?: string | null): string {
  if (!descricao) return ""
  const texto = descricao.replace(/\r\n?/g, "\n")
  const m = CABECALHO.exec(texto)
  if (!m) return texto.trim()
  const antes = texto.slice(0, m.index)
  const depois = texto.slice(m.index + m[0].length)
  const fim = depois.indexOf(FIM)
  // Sem a marca de fim (alguém apagou à mão), o bloco vai até o fim do texto.
  const resto = fim >= 0 ? depois.slice(fim + FIM.length) : ""
  return `${antes.trimEnd()}\n\n${resto.trimStart()}`.trim()
}

/**
 * O texto da tarefa com o parecer no alto, para a Tayane ler primeiro.
 * O que já estava escrito (CPF, telefone, recado) fica embaixo, intacto.
 */
export function textoComAnalise(descricao: string | null | undefined, analise: Analise): string {
  const [ano, mes, dia] = analise.data.split("-")
  const bloco = [
    `[Análise do Claude — ${dia}/${mes}/${ano}] Caso ${NO_TEXTO[analise.resultado]}`,
    analise.parecer.replace(/\r\n?/g, "\n").trim(),
    FIM,
  ].join("\n")
  const resto = semAnalise(descricao)
  return resto ? `${bloco}\n\n${resto}` : bloco
}

/** Para onde a análise manda a tarefa: forte e médio vão à vídeo (como no TickTick). */
export function destinoDaAnalise(resultado: ResultadoAnalise): "agendar-video" | "lead-fraco" {
  return resultado === "FRACO" ? "lead-fraco" : "agendar-video"
}
