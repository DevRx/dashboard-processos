import "server-only"
import { supabase } from "@/lib/supabase/server"
import { mesmoNome } from "@/lib/domain/cliente/identificacao"

/**
 * Liga a intimação ao processo quando o processo ainda não tem número.
 *
 * Desde que o cadastro deixou de pedir número CNJ, o processo nasce da
 * conclusão de JUDICIAL › PROTOCOLO sem número nenhum — ele só existe
 * depois da distribuição. O casamento por número, que é o caminho
 * normal, não acha esses casos: eram 99 intimações reais e nenhuma
 * ligada a processo.
 *
 * Aqui o encontro é pelo **nome do destinatário**, que o DJEN manda em
 * toda comunicação. Quando bate, a intimação traz de brinde o número,
 * o tribunal e o órgão julgador — os três campos que ninguém digita
 * mais.
 *
 * **Só casa quando não há dúvida**: um único cliente com aquele nome e
 * um único processo judicial sem número desse cliente. Em qualquer
 * ambiguidade devolve nada e a intimação fica solta, como ficaria de
 * todo modo. Errar aqui é pior que não casar: seria juntar o prazo de
 * uma pessoa à pasta de outra.
 */

export type ProcessoSemNumero = {
  id: string
  clienteId: string
  clienteNome: string
}

/** Os processos judiciais à espera do número da distribuição. */
export async function processosEsperandoNumero(
  idsEscritorio: string[]
): Promise<ProcessoSemNumero[]> {
  const { data, error } = await supabase
    .from("processos")
    .select("id, cliente_id, clientes!inner(nome)")
    .in("user_id", idsEscritorio)
    .eq("esfera", "JUDICIAL")
    .is("numero", null)

  if (error || !data) return []

  return data.map((p) => {
    const cliente = p.clientes as unknown as { nome?: string } | { nome?: string }[] | null
    const nome = Array.isArray(cliente) ? cliente[0]?.nome : cliente?.nome
    return {
      id: p.id as string,
      clienteId: p.cliente_id as string,
      clienteNome: nome ?? "",
    }
  })
}

/**
 * Qual processo é o desta intimação? `null` quando não dá para saber.
 */
export function processoDoDestinatario(
  destinatario: string | null | undefined,
  candidatos: readonly ProcessoSemNumero[]
): ProcessoSemNumero | null {
  if (!destinatario?.trim()) return null
  const achados = candidatos.filter((p) => mesmoNome(p.clienteNome, destinatario))
  return achados.length === 1 ? achados[0] : null
}

export type DadosDaDistribuicao = {
  processoId: string
  numero: string | null
  tribunal: string | null
  vara: string | null
}

/**
 * Grava no processo o que a intimação trouxe.
 *
 * Só preenche o que está vazio: se alguém já corrigiu o tribunal à
 * mão, o DJEN não passa por cima.
 */
export async function anotarDistribuicao(dados: DadosDaDistribuicao): Promise<boolean> {
  const campos: Record<string, string> = {}
  if (dados.numero?.trim()) campos.numero = dados.numero.trim()
  if (dados.tribunal?.trim()) campos.tribunal = dados.tribunal.trim()
  if (dados.vara?.trim()) campos.vara = dados.vara.trim()
  if (!Object.keys(campos).length) return false

  const { error } = await supabase
    .from("processos")
    .update(campos)
    .eq("id", dados.processoId)
    .is("numero", null)

  if (error) {
    console.error("Anotar distribuição no processo:", error.message)
    return false
  }
  return true
}
