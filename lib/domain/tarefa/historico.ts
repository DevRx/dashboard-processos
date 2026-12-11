// ─────────────────────────────────────────────────────────
// Domínio: o histórico completo da tarefa
//
// O banco guarda o que aconteceu em linhas soltas (a visão
// `atividades_tarefa`): entrar numa etapa, sair dela, um evento. Quem
// lê o histórico quer ações: "Tayane moveu de Lead fraco para Revisão
// da análise". Uma ação é o conjunto de linhas do mesmo autor no mesmo
// instante — mover é sair e entrar na mesma transação, então as duas
// linhas têm o mesmo `em`.
//
// É a mesma conta que o relatório de produtividade vai fazer depois:
// uma ação = um par distinto (tarefa, autor, instante).
// ─────────────────────────────────────────────────────────

import { ESFERA_AMARELO_LABEL, ETAPAS, type EtapaId } from "./fluxo"
import { TIME_LABEL, type TimeTarefa } from "./time"
import { EVENTO_VERBO, EVENTOS_TAREFA, type TipoEventoTarefa } from "./duvida"

/** Uma linha da visão `atividades_tarefa`. */
export type LinhaAtividade = {
  autorId: string | null
  em: string
  /** CRIADA, ENTROU, SAIU_<motivo> ou um tipo de `eventos_tarefa`. */
  tipo: string
  setor: TimeTarefa | null
  etapa: string | null
  responsavelId: string | null
  texto: string | null
  statusDe: string | null
  statusPara: string | null
}

export type AcaoHistorico = {
  chave: string
  em: string
  autorId: string | null
  /** O que a pessoa fez, sem o nome dela: "moveu de A para B". */
  frases: string[]
  /** Texto que acompanha a ação (a pergunta da dúvida, o que foi editado). */
  textos: string[]
  /** Depois desta ação não sobrou parte aberta: a tarefa acabou aqui. */
  concluiu: boolean
}

const STATUS_LABEL: Record<string, string> = {
  PENDENTE: "Pendente",
  EM_ANDAMENTO: "Em andamento",
  CONCLUIDA: "Concluída",
  CANCELADA: "Cancelada",
}

function ehEtapa(id: string | null): id is EtapaId {
  return Boolean(id && id in ETAPAS)
}

function ehEvento(tipo: string): tipo is TipoEventoTarefa {
  return (EVENTOS_TAREFA as readonly string[]).includes(tipo)
}

/** "Azul › Lead fraco"; no amarelo, "Amarelo › Judicial › Protocolo". */
export function nomeDoLugarNoHistorico(setor: TimeTarefa | null, etapa: string | null) {
  const time = setor ? TIME_LABEL[setor] : "Sem time"
  if (!ehEtapa(etapa)) return etapa ? `${time} › ${etapa}` : time
  const e = ETAPAS[etapa]
  return `${time} › ${e.esfera ? `${ESFERA_AMARELO_LABEL[e.esfera]} › ${e.nome}` : e.nome}`
}

function juntar(itens: string[]) {
  const unicos = [...new Set(itens)]
  if (unicos.length <= 1) return unicos[0] ?? ""
  return `${unicos.slice(0, -1).join(", ")} e ${unicos[unicos.length - 1]}`
}

function lugarDe(l: LinhaAtividade) {
  return `${l.setor ?? ""}|${l.etapa ?? ""}`
}

/**
 * Agrupa as linhas em ações e escreve cada uma. Devolve da mais nova
 * para a mais antiga, que é como a aba lê.
 *
 * `nomeDe` traduz id de pessoa em nome; id nulo é ação do sistema
 * (a tarefa entrou no fluxo sozinha, ou quem fez saiu do escritório).
 */
export function montarHistorico(
  linhas: readonly LinhaAtividade[],
  nomeDe: (id: string | null) => string
): AcaoHistorico[] {
  const ordenadas = [...linhas].sort(
    (a, b) => Date.parse(a.em) - Date.parse(b.em) || a.tipo.localeCompare(b.tipo)
  )

  const grupos = new Map<string, LinhaAtividade[]>()
  for (const l of ordenadas) {
    const chave = `${l.autorId ?? "sistema"}@${new Date(l.em).toISOString()}`
    const g = grupos.get(chave)
    if (g) g.push(l)
    else grupos.set(chave, [l])
  }

  let abertas = 0
  const acoes: AcaoHistorico[] = []

  for (const [chave, grupo] of grupos) {
    const autorId = grupo[0].autorId
    const frases: string[] = []
    const textos: string[] = []

    const entrou = grupo.filter((l) => l.tipo === "ENTROU")
    const saiu = (motivo: string) => grupo.filter((l) => l.tipo === `SAIU_${motivo}`)
    const movidas = saiu("MOVIDA")
    const removidas = saiu("REMOVIDA")
    const concluidas = saiu("CONCLUIDA")
    const fechadas = saiu("TAREFA_FECHADA")
    const comQuem = (ls: LinhaAtividade[]) => {
      const nomes = ls.filter((l) => l.responsavelId).map((l) => nomeDe(l.responsavelId))
      return nomes.length ? ` — com ${juntar(nomes)}` : ""
    }

    if (grupo.some((l) => l.tipo === "CRIADA")) frases.push("criou a tarefa")

    // Trocar responsáveis: sai alguém e entra alguém na MESMA etapa.
    const lugaresRemovidos = new Set(removidas.map(lugarDe))
    const trocas = entrou.filter((l) => lugaresRemovidos.has(lugarDe(l)))
    const entradasDeVerdade = entrou.filter((l) => !lugaresRemovidos.has(lugarDe(l)))

    if (movidas.length) {
      frases.push(
        `moveu de ${juntar(movidas.map((l) => nomeDoLugarNoHistorico(l.setor, l.etapa)))} para ${
          entradasDeVerdade.length
            ? juntar(entradasDeVerdade.map((l) => nomeDoLugarNoHistorico(l.setor, l.etapa)))
            : "outro lugar"
        }${comQuem(entradasDeVerdade)}`
      )
    } else if (entradasDeVerdade.length) {
      frases.push(
        `pôs em ${juntar(entradasDeVerdade.map((l) => nomeDoLugarNoHistorico(l.setor, l.etapa)))}${comQuem(entradasDeVerdade)}`
      )
    }

    for (const lugar of new Set(removidas.map(lugarDe))) {
      const sairam = removidas.filter((l) => lugarDe(l) === lugar)
      const entraram = trocas.filter((l) => lugarDe(l) === lugar)
      const onde = nomeDoLugarNoHistorico(sairam[0].setor, sairam[0].etapa)
      const quemSaiu = juntar(sairam.map((l) => nomeDe(l.responsavelId)))
      frases.push(
        entraram.length
          ? `trocou os responsáveis de ${onde}: sai ${quemSaiu}, entra ${juntar(entraram.map((l) => nomeDe(l.responsavelId)))}`
          : `tirou ${quemSaiu} de ${onde}`
      )
    }

    for (const lugar of new Set(concluidas.map(lugarDe))) {
      const partes = concluidas.filter((l) => lugarDe(l) === lugar)
      const onde = nomeDoLugarNoHistorico(partes[0].setor, partes[0].etapa)
      const deOutros = partes.filter((l) => l.responsavelId && l.responsavelId !== autorId)
      frases.push(
        partes.length > 1
          ? `concluiu ${onde} para todos`
          : deOutros.length
            ? `concluiu ${onde} (a parte de ${nomeDe(deOutros[0].responsavelId)})`
            : `concluiu ${onde}`
      )
    }

    if (fechadas.length) {
      frases.push(`fechou a tarefa, que estava em ${juntar(fechadas.map((l) => nomeDoLugarNoHistorico(l.setor, l.etapa)))}`)
    }

    for (const l of grupo) {
      if (!ehEvento(l.tipo)) continue
      if (l.tipo === "STATUS_ALTERADO") {
        frases.push(
          `mudou o status de ${STATUS_LABEL[l.statusDe ?? ""] ?? l.statusDe ?? "—"} para ${
            STATUS_LABEL[l.statusPara ?? ""] ?? l.statusPara ?? "—"
          }`
        )
      } else if (l.tipo === "TAREFA_EDITADA" || l.tipo === "TESE_REGISTRADA") {
        // O texto aqui é a lista do que mudou, e completa a frase.
        frases.push(l.texto ? `${EVENTO_VERBO[l.tipo]}: ${l.texto}` : EVENTO_VERBO[l.tipo])
      } else {
        frases.push(EVENTO_VERBO[l.tipo])
        if (l.texto) textos.push(l.texto)
      }
    }

    abertas += entrou.length - movidas.length - removidas.length - concluidas.length - fechadas.length
    const concluiu = concluidas.length > 0 && abertas <= 0

    if (frases.length) {
      acoes.push({ chave, em: grupo[0].em, autorId, frases, textos, concluiu })
    }
  }

  return acoes.reverse()
}

// ── Edição da tarefa ──────────────────────────────────────

const PRIORIDADE_LABEL: Record<string, string> = {
  BAIXA: "baixa",
  MEDIA: "média",
  ALTA: "alta",
  URGENTE: "urgente",
}

/** Os campos da tarefa que contam como edição no histórico. */
export type CamposEditaveis = {
  titulo?: string | null
  descricao?: string | null
  data?: string | null
  hora?: string | null
  prioridade?: string | null
  setor?: string | null
  responsavelId?: string | null
  pasta?: string | null
  linkDrive?: string | null
}

/**
 * O que mudou, em português, para completar "editou a tarefa: …".
 * Só olha os campos que vieram no pedido (`depois`); null se nada
 * mudou de fato — salvar sem mexer não é evento.
 *
 * O texto não leva conteúdo (o título novo, o relato): o histórico diz
 * O QUE mudou, e a tarefa mostra como ficou.
 */
export function descreverEdicao(
  antes: CamposEditaveis,
  depois: CamposEditaveis,
  nomeDe: (id: string | null) => string = () => "outra pessoa"
): string | null {
  // A data volta do banco como "2026-12-11T00:00:00+00:00" e a hora
  // como "14:00:00"; o formulário manda "2026-12-11" e "14:00". Sem
  // normalizar, salvar sem mexer viraria "editou a data".
  const vazio = (campo: keyof CamposEditaveis, v: unknown) => {
    if (v === undefined || v === null || v === "") return null
    const t = String(v)
    return campo === "data" ? t.slice(0, 10) : campo === "hora" ? t.slice(0, 5) : t
  }
  const mudou = (campo: keyof CamposEditaveis) =>
    campo in depois && depois[campo] !== undefined && vazio(campo, antes[campo]) !== vazio(campo, depois[campo])
  const time = (v?: string | null) => (v && v in TIME_LABEL ? TIME_LABEL[v as TimeTarefa] : "sem time")

  const partes: string[] = []
  if (mudou("titulo")) partes.push("o título")
  if (mudou("descricao")) partes.push("o texto do caso")
  if (mudou("data")) partes.push("a data")
  if (mudou("hora")) partes.push("a hora")
  if (mudou("prioridade")) {
    partes.push(
      `a prioridade (${PRIORIDADE_LABEL[antes.prioridade ?? ""] ?? "—"} → ${PRIORIDADE_LABEL[depois.prioridade ?? ""] ?? "—"})`
    )
  }
  if (mudou("setor")) partes.push(`o time (${time(antes.setor)} → ${time(depois.setor)})`)
  if (mudou("responsavelId")) {
    partes.push(depois.responsavelId ? `o responsável (agora ${nomeDe(depois.responsavelId)})` : "o responsável (ninguém)")
  }
  if (mudou("pasta")) partes.push("a pasta")
  if (mudou("linkDrive")) partes.push(depois.linkDrive ? "o link do Drive" : "o link do Drive (apagado)")

  return partes.length ? juntar(partes) : null
}
