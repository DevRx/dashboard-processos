import "server-only"
import { supabase } from "@/lib/supabase/server"
import { clienteDoTitulo } from "@/lib/domain/cliente/identificacao"

/**
 * Concluir o protocolo judicial abre o processo em Processos ›
 * Judicial.
 *
 * O trabalho do amarelo em JUDICIAL › PROTOCOLO termina quando a ação
 * é distribuída. Antes, alguém tinha de ir a Processos e cadastrar o
 * caso à mão — digitando número, tribunal e vara que o DJEN traz de
 * graça na primeira intimação. Agora o processo nasce da conclusão.
 *
 * **Sem número de propósito.** O número CNJ existe depois de
 * distribuir, e é o DJEN que o trará. Pedir aqui seria pedir um dado
 * que ninguém tem no momento de concluir.
 *
 * **O cliente vem do título**, pela convenção do escritório (nome + 4
 * últimos dígitos do celular — lib/domain/cliente/identificacao). Em
 * cerca de um título em seis a convenção não foi seguida, e aí o
 * processo não nasce: o resultado diz o motivo, e a conclusão da etapa
 * NÃO é desfeita por isso. Concluir é o registro de um trabalho que
 * aconteceu de verdade; não cabe recusá-lo porque o título estava fora
 * do padrão.
 */

export type ResultadoProcessoJudicial =
  | { criou: true; processoId: string; clienteId: string }
  | { criou: false; motivo: string }

export async function abrirProcessoJudicial(
  tarefaId: string,
  userId: string
): Promise<ResultadoProcessoJudicial> {
  const { data: tarefa, error: erroTarefa } = await supabase
    .from("tarefas")
    .select("id, titulo, processo_id")
    .eq("id", tarefaId)
    .maybeSingle()

  if (erroTarefa || !tarefa) {
    return { criou: false, motivo: "Não foi possível ler a tarefa concluída." }
  }

  // Já tem processo: nada a abrir. Acontece quando a ação volta para o
  // protocolo (emenda, redistribuição) e é concluída de novo.
  if (tarefa.processo_id) {
    return { criou: false, motivo: "A tarefa já estava ligada a um processo." }
  }

  const { data: clientes, error: erroClientes } = await supabase
    .from("clientes")
    .select("id, nome, telefone, beneficio")

  if (erroClientes || !clientes) {
    return { criou: false, motivo: "Não foi possível ler a lista de clientes." }
  }

  const cliente = clienteDoTitulo(tarefa.titulo as string, clientes)
  if (!cliente) {
    return {
      criou: false,
      motivo:
        `Não deu para saber de quem é o processo pelo título "${tarefa.titulo}". ` +
        "O escritório identifica o cliente por nome + 4 últimos dígitos do celular; " +
        "abra o processo à mão em Processos › Judicial.",
    }
  }

  const { data: processo, error: erroProcesso } = await supabase
    .from("processos")
    .insert({
      user_id: userId,
      cliente_id: cliente.id,
      // Texto livre, como na importação do GERID: a espécie exata vem
      // depois, da própria ação. Vazio seria pior que impreciso — a
      // coluna é NOT NULL e a classificação por família reconhece
      // texto, não igualdade.
      // O benefício que o cliente já tem na ficha, quando tem: o caso
      // judicial costuma ser a continuação do administrativo. Sem
      // ficha preenchida, "A classificar" — a coluna é NOT NULL, e
      // texto impreciso é melhor que recusar de abrir o processo.
      beneficio: cliente.beneficio?.trim() || "A classificar",
      esfera: "JUDICIAL",
      status: "EM_ANALISE",
      data_entrada: new Date().toISOString().slice(0, 10),
    })
    .select("id")
    .single()

  if (erroProcesso || !processo) {
    return {
      criou: false,
      motivo: `Não foi possível abrir o processo (${erroProcesso?.message ?? "erro desconhecido"}).`,
    }
  }

  // A tarefa passa a apontar para o processo: é o que faz a intimação
  // que chegar depois encontrar o caso, e o que evita abrir dois
  // processos se a etapa for concluída outra vez.
  const { error: erroLigar } = await supabase
    .from("tarefas")
    .update({ processo_id: processo.id })
    .eq("id", tarefaId)

  if (erroLigar) {
    // O processo existe; só o vínculo falhou. Dizer isso é melhor que
    // fingir sucesso — e melhor que apagar o processo, que já pode
    // estar na tela de alguém.
    return {
      criou: false,
      motivo:
        "O processo foi aberto, mas não ficou ligado à tarefa. " +
        "Confira em Processos › Judicial antes de concluir de novo.",
    }
  }

  return { criou: true, processoId: processo.id as string, clienteId: cliente.id as string }
}
