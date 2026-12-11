import "server-only"
import { supabase } from "@/lib/supabase/server"
import { consultarComunicacoesDjen } from "@/lib/integracoes/djen"
import { calcularPrazoFinal } from "@/lib/domain/prazo"
import { gerarTarefasDasIntimacoes } from "./gerar-tarefas"
import { analisarIntimacoes } from "./analisar"
import { idsDoEscritorio } from "@/lib/escritorio"
import {
  anotarDistribuicao,
  processoDoDestinatario,
  processosEsperandoNumero,
} from "./casar-processo"

/**
 * Uma passada completa no DJEN: busca, guarda o que é novo e abre as
 * tarefas dos prazos.
 *
 * Vive fora da rota porque tem dois acionadores — o botão da tela e a
 * rotina agendada — e eles precisam fazer exatamente a mesma coisa.
 * Duas cópias divergem no primeiro ajuste, e a que roda de madrugada
 * é justamente a que ninguém vê divergir.
 */

/** Janela padrão da busca: o suficiente para não perder o que chegou. */
export const DIAS_PADRAO = 30

export type ResultadoSincronizacao =
  | {
      ok: true
      encontradas: number
      novas: number
      tarefasCriadas: number
      analisadas: number
      periodo: { dataInicio: string; dataFim: string }
    }
  | { ok: false; motivo: string }

function diasAtras(dias: number) {
  return new Date(Date.now() - dias * 86_400_000).toISOString().slice(0, 10)
}

export async function sincronizarDjen(params: {
  userId: string
  numeroOab: string
  ufOab: string
  dataInicio?: string
  dataFim?: string
  criarTarefas?: boolean
  time?: string | null
  /** Triagem por IA antes de abrir as tarefas. Sem chave, é ignorada. */
  analisar?: boolean
}): Promise<ResultadoSincronizacao> {
  const dataInicio = params.dataInicio ?? diasAtras(DIAS_PADRAO)
  const dataFim = params.dataFim ?? new Date().toISOString().slice(0, 10)

  const resultado = await consultarComunicacoesDjen({
    numeroOab: params.numeroOab,
    ufOab: params.ufOab,
    dataInicio,
    dataFim,
  })

  if (!resultado.ok) return { ok: false, motivo: resultado.motivo }

  const idsEscritorio = await idsDoEscritorio()

  // Os números CNJ já cadastrados, para casar a intimação com o
  // processo sem uma consulta por item.
  const { data: processos } = await supabase
    .from("processos")
    .select("id, numero")
    .in("user_id", idsEscritorio)
    .not("numero", "is", null)

  const porNumero = new Map(
    (processos ?? []).map((p) => [
      String(p.numero).replace(/\D/g, ""),
      p.id as string,
    ])
  )

  // E os que ainda esperam a distribuição: nasceram da conclusão do
  // protocolo judicial, sem número. Para eles o encontro é pelo nome
  // do destinatário, e a própria intimação traz número, tribunal e
  // vara.
  const esperandoNumero = await processosEsperandoNumero(idsEscritorio)
  /** O que anotar nos processos depois de montar as linhas. */
  const distribuicoes: {
    processoId: string
    numero: string | null
    tribunal: string | null
    vara: string | null
  }[] = []

  /** Processo que ganhou número nesta rodada → não serve para o próximo. */
  const jaCasados = new Set<string>()

  function acharProcesso(c: {
    numeroProcesso?: string | null
    numeroProcessoMascara?: string | null
    destinatario?: string | null
    siglaTribunal?: string | null
    nomeOrgao?: string | null
  }): string | null {
    const porCNJ = porNumero.get((c.numeroProcesso ?? "").replace(/\D/g, ""))
    if (porCNJ) return porCNJ

    const candidatos = esperandoNumero.filter((p) => !jaCasados.has(p.id))
    const achado = processoDoDestinatario(c.destinatario, candidatos)
    if (!achado) return null

    jaCasados.add(achado.id)
    // O número que chega aqui passa a valer para as próximas
    // comunicações do mesmo processo, nesta e nas próximas rodadas.
    const so = (c.numeroProcesso ?? "").replace(/\D/g, "")
    if (so) porNumero.set(so, achado.id)
    distribuicoes.push({
      processoId: achado.id,
      // Com máscara: é assim que o número aparece na capa dos autos e
      // é assim que alguém vai procurá-lo na tela. O número cru serve
      // para comparar, não para ler.
      numero: c.numeroProcessoMascara?.trim() || c.numeroProcesso || null,
      tribunal: c.siglaTribunal ?? null,
      vara: c.nomeOrgao ?? null,
    })
    return achado.id
  }


  const { data: existentes } = await supabase
    .from("comunicacoes_djen")
    .select("djen_id")
    .in("user_id", await idsDoEscritorio())

  const jaTenho = new Set((existentes ?? []).map((e) => String(e.djen_id)))
  const novas = resultado.dados.filter((c) => !jaTenho.has(String(c.idDjen)))

  if (novas.length === 0) {
    return {
      ok: true,
      encontradas: resultado.dados.length,
      novas: 0,
      tarefasCriadas: 0,
      analisadas: 0,
      periodo: { dataInicio, dataFim },
    }
  }

  const linhas = novas.map((c) => ({
    user_id: params.userId,
    djen_id: c.idDjen,
    numero_processo: c.numeroProcesso,
    numero_processo_mascara: c.numeroProcessoMascara,
    sigla_tribunal: c.siglaTribunal,
    nome_orgao: c.nomeOrgao,
    tipo_comunicacao: c.tipoComunicacao,
    tipo_documento: c.tipoDocumento,
    nome_classe: c.nomeClasse,
    destinatario: c.destinatario,
    data_disponibilizacao: c.dataDisponibilizacao,
    texto: c.texto,
    link: c.link,
    prazo_dias: c.prazo?.dias ?? null,
    prazo_trecho: c.prazo?.trecho ?? null,
    prazo_estimado: c.prazo
      ? calcularPrazoFinal(c.dataDisponibilizacao, c.prazo.dias, c.siglaTribunal)
      : null,
    processo_id: acharProcesso(c),
  }))

  // Os processos que acabaram de ser reconhecidos ganham número,
  // tribunal e vara — os três campos que saíram do cadastro.
  for (const d of distribuicoes) await anotarDistribuicao(d)

  const { data: gravadas, error } = await supabase
    .from("comunicacoes_djen")
    .insert(linhas)
    .select(
      "id, processo_id, tarefa_id, prazo_estimado, prazo_dias, tipo_documento, tipo_comunicacao, destinatario, numero_processo_mascara, sigla_tribunal, nome_orgao, link, texto"
    )

  if (error) {
    console.error("Gravar intimações:", error.message)
    return { ok: false, motivo: "gravacao_falhou" }
  }

  let tarefasCriadas = 0
  let analisadas = 0

  // A triagem vem antes da tarefa de propósito: é ela que diz se o
  // prazo do texto é do escritório, e isso muda o que a tarefa vira.
  if (params.analisar !== false && gravadas) {
    const triagem = await analisarIntimacoes(params.userId, gravadas)
    analisadas = triagem.analisadas
  }

  // O prazo já vem com data; deixar a tarefa para um clique seguinte é
  // onde o prazo se perde.
  if (params.criarTarefas !== false && gravadas) {
    // Relê do banco: as linhas em memória não têm a análise que
    // acabou de ser gravada, e é dela que sai o título da tarefa.
    const { data: comAnalise } = await supabase
      .from("comunicacoes_djen")
      .select(
        "id, processo_id, tarefa_id, prazo_estimado, prazo_dias, tipo_documento, tipo_comunicacao, destinatario, numero_processo_mascara, sigla_tribunal, nome_orgao, link, texto, ia_tipo_ato, ia_providencia, ia_urgencia, ia_prazo_de_quem, aviso_tarefa_id, ia_evento_tipo, ia_evento_data, ia_evento_hora, ia_evento_local, ia_mensagem_cliente"
      )
      .in("user_id", await idsDoEscritorio())
      .in("id", gravadas.map((g) => g.id))

    const geracao = await gerarTarefasDasIntimacoes(
      params.userId,
      comAnalise ?? gravadas,
      params.time
    )
    tarefasCriadas = geracao.criadas
  }

  return {
    ok: true,
    encontradas: resultado.dados.length,
    novas: novas.length,
    tarefasCriadas,
    analisadas,
    periodo: { dataInicio, dataFim },
  }
}
