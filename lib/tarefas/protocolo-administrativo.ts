import "server-only"
import { supabase } from "@/lib/supabase/server"
import { idsDoEscritorio } from "@/lib/escritorio"
import { clienteDoTitulo } from "@/lib/domain/cliente/identificacao"
import { categorizarBeneficio, precisaClassificar } from "@/lib/domain/beneficio"

/**
 * Concluir ADM › Protocolo (ou ADM › Prioridade) passa o caso para
 * Processos › Administrativo — com a data do protocolo.
 *
 * Pedido do Zeca (11/12/2026): a data do cartão no Administrativo é "a
 * data que ela foi passada para lá, ou seja, depois do protocolo". Até
 * aqui o caso só chegava à fila se alguém o cadastrasse à mão, e a data
 * que aparecia era a que a pessoa digitou — por isso ela passava por
 * data do cadastro. Agora quem dá a data é a conclusão do protocolo,
 * que é quando o caso de fato passa para lá.
 *
 * Gêmeo de protocolo-judicial.ts, com uma diferença: no administrativo
 * o caso pode já existir (cadastrado à mão antes, ou vindo do GERID).
 * Aí não se abre outro — liga a tarefa a ele e grava a data do
 * protocolo nele. Dois processos do mesmo BPC para o mesmo cliente
 * seriam dois cartões dizendo coisas diferentes.
 *
 * **O cliente vem do título** (nome + 4 últimos dígitos do celular).
 * Fora da convenção, o processo não nasce e o resultado diz por quê —
 * a conclusão da etapa NÃO é desfeita: ela registra um trabalho que
 * aconteceu de verdade.
 */

export type ResultadoProcessoAdministrativo =
  | { criou: boolean; processoId: string; clienteId: string }
  | { criou: false; motivo: string }

/** Hoje no fuso do escritório — depois das 21h o UTC já é amanhã. */
function hoje(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
}

const ENCERRADOS = new Set(["CONCLUIDO", "ARQUIVADO"])

type ProcessoDoCliente = {
  id: string
  beneficio: string | null
  esfera: string | null
  status: string
  created_at: string
}

export async function passarParaAdministrativo(
  tarefaId: string,
  userId: string
): Promise<ResultadoProcessoAdministrativo> {
  const escritorio = await idsDoEscritorio()
  const dataProtocolo = hoje()

  const { data: tarefa, error: erroTarefa } = await supabase
    .from("tarefas")
    .select("id, titulo, processo_id")
    .eq("id", tarefaId)
    .maybeSingle()

  if (erroTarefa || !tarefa) {
    return { criou: false, motivo: "Não foi possível ler a tarefa concluída." }
  }

  // A tarefa já aponta para um processo administrativo: o protocolo
  // aconteceu agora, então é a data dele que passa a valer.
  if (tarefa.processo_id) {
    const { data: ligado } = await supabase
      .from("processos")
      .update({ data_entrada: dataProtocolo })
      .eq("id", tarefa.processo_id)
      .in("user_id", escritorio)
      .or("esfera.is.null,esfera.eq.ADMINISTRATIVO")
      .select("id, cliente_id")
      .maybeSingle()

    if (ligado) return { criou: false, processoId: ligado.id as string, clienteId: ligado.cliente_id as string }
    return { criou: false, motivo: "A tarefa já estava ligada a um processo." }
  }

  const { data: clientes, error: erroClientes } = await supabase
    .from("clientes")
    .select("id, nome, telefone, beneficio")
    .in("user_id", escritorio)

  if (erroClientes || !clientes) {
    return { criou: false, motivo: "Não foi possível ler a lista de clientes." }
  }

  const cliente = clienteDoTitulo(tarefa.titulo as string, clientes)
  if (!cliente) {
    return {
      criou: false,
      motivo:
        `Não deu para saber de quem é o protocolo pelo título "${tarefa.titulo}". ` +
        "O escritório identifica o cliente por nome + 4 últimos dígitos do celular; " +
        "abra o caso à mão em Processos › Administrativo.",
    }
  }

  // O benefício que está na ficha do cliente. Sem ele, "A classificar":
  // o cartão cai na faixa de quem ainda não disse o que pediu, em vez de
  // ir para uma família errada.
  const beneficioFicha = (cliente.beneficio as string | null)?.trim() || ""
  const beneficio = beneficioFicha || "A classificar"

  const { data: doCliente } = await supabase
    .from("processos")
    .select("id, beneficio, esfera, status, created_at")
    .eq("cliente_id", cliente.id)
    .in("user_id", escritorio)
    .order("created_at", { ascending: false })

  // Caso administrativo aberto da mesma família (ou o único aberto,
  // quando a ficha não diz o benefício): é ele que acabou de ser
  // protocolado.
  const abertos = ((doCliente ?? []) as ProcessoDoCliente[]).filter(
    (p) => (!p.esfera || p.esfera === "ADMINISTRATIVO") && !ENCERRADOS.has(p.status)
  )
  const mesmo = beneficioFicha
    ? abertos.find(
        (p) =>
          !precisaClassificar(p.beneficio) &&
          categorizarBeneficio(p.beneficio) === categorizarBeneficio(beneficioFicha)
      )
    : abertos.length === 1
      ? abertos[0]
      : undefined

  let processoId: string
  let criou: boolean

  if (mesmo) {
    const { error } = await supabase
      .from("processos")
      .update({ data_entrada: dataProtocolo })
      .eq("id", mesmo.id)
    if (error) {
      return { criou: false, motivo: `Não foi possível gravar a data do protocolo (${error.message}).` }
    }
    processoId = mesmo.id
    criou = false
  } else {
    const { data: novo, error } = await supabase
      .from("processos")
      .insert({
        user_id: userId,
        cliente_id: cliente.id,
        beneficio,
        esfera: "ADMINISTRATIVO",
        // Protocolado: agora é com o INSS.
        status: "AGUARDANDO_INSS",
        data_entrada: dataProtocolo,
      })
      .select("id")
      .single()

    if (error || !novo) {
      return {
        criou: false,
        motivo: `Não foi possível abrir o processo (${error?.message ?? "erro desconhecido"}).`,
      }
    }
    processoId = novo.id as string
    criou = true
  }

  // A tarefa passa a apontar para o processo: concluir de novo (o
  // protocolo voltou por exigência) acha o caso em vez de abrir outro.
  const { error: erroLigar } = await supabase
    .from("tarefas")
    .update({ processo_id: processoId })
    .eq("id", tarefaId)

  if (erroLigar) {
    return {
      criou: false,
      motivo:
        "O caso passou para o Administrativo, mas não ficou ligado à tarefa. " +
        "Confira em Processos › Administrativo antes de concluir de novo.",
    }
  }

  return { criou, processoId, clienteId: cliente.id as string }
}
