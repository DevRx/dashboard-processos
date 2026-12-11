import { NextRequest, NextResponse } from "next/server"
import { supabase } from "@/lib/supabase/server"
import { getCurrentUser } from "@/lib/auth"
import { idsDoEscritorio } from "@/lib/escritorio"
import {
  isTimeTarefa,
  nomeDoLugarNoHistorico,
  padraoDoTermo,
  tarefaCombina,
  termoMaisSeletivo,
  termosDaBusca,
  textoCombina,
  trechoDaBusca,
  type TimeTarefa,
} from "@/lib/domain/tarefa"

/**
 * A busca do topo de todas as telas (pedido do Zeca, 11/12/2026): achar
 * o cliente sempre, pelo nome, por um número (telefone, processo, NB)
 * ou pelo CPF.
 *
 * Olha dois lugares, porque o cliente mora nos dois: o cadastro de
 * clientes e as tarefas. Muitas tarefas vindas do TickTick não têm
 * cadastro e só sabem do cliente pelo título ("MARIA 4444") e pelo
 * texto (CPF e senha). As abertas vêm primeiro; as concluídas também
 * aparecem, para o caso antigo não sumir.
 */

const MAX_CLIENTES = 6
const MAX_TAREFAS = 8
// O banco separa as candidatas por um termo só; a regra completa (todas
// as palavras, sem acento) decide depois, aqui.
const CANDIDATAS = 300

export type ClienteAchado = {
  id: string
  nome: string
  cpf: string | null
  telefone: string | null
}

export type TarefaAchada = {
  id: string
  titulo: string
  descricao: string | null
  tipo: string | null
  setor: TimeTarefa | null
  lugar: string
  aberta: boolean
  data: string
  trecho: string | null
}

type LinhaCliente = {
  id: string
  nome: string
  cpf: string | null
  telefone: string | null
  beneficio: string | null
  processos: { numero: string | null }[] | null
}

type LinhaTarefa = {
  id: string
  titulo: string
  descricao: string | null
  status: string
  data: string
  setor: string | null
  pasta: string | null
  tipo: string | null
}

/**
 * O trecho do resultado mostra onde a busca bateu, e o CPF costuma estar
 * ao lado da senha. A senha nunca aparece na lista: fica só na Tese do
 * Caso, escondida, com o olho e o copiar.
 */
function semSenha(texto: string | null) {
  return texto?.replace(/(senha[^:=–\n-]{0,24}[:=–-]\s*)\S+/gi, "$1••••") ?? null
}

async function buscarClientes(escritorio: string[], termos: string[]): Promise<ClienteAchado[]> {
  const linhas: LinhaCliente[] = []
  const PAGINA = 1000
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabase
      .from("clientes")
      .select("id, nome, cpf, telefone, beneficio, processos(numero)")
      .in("user_id", escritorio)
      .order("nome", { ascending: true })
      .range(de, de + PAGINA - 1)
    if (error) throw error
    linhas.push(...((data ?? []) as LinhaCliente[]))
    if (!data || data.length < PAGINA) break
  }

  return linhas
    .filter((c) =>
      textoCombina(
        [c.nome, c.cpf, c.telefone, c.beneficio, ...(c.processos ?? []).map((p) => p.numero)].filter(Boolean).join("\n"),
        termos
      )
    )
    .slice(0, MAX_CLIENTES)
    .map((c) => ({ id: c.id, nome: c.nome, cpf: c.cpf, telefone: c.telefone }))
}

async function buscarTarefas(escritorio: string[], termos: string[]): Promise<TarefaAchada[]> {
  const padrao = padraoDoTermo(termoMaisSeletivo(termos))
  // Título e texto em consultas separadas: um nome comum no meio de
  // muitos textos não pode empurrar para fora a tarefa que o tem no título.
  const consulta = (coluna: "titulo" | "descricao") =>
    supabase
      .from("tarefas")
      .select("id, titulo, descricao, status, data, setor, pasta, tipo")
      .in("user_id", escritorio)
      .filter(coluna, "imatch", padrao)
      .order("data", { ascending: false })
      .limit(CANDIDATAS)
  const [noTitulo, noTexto] = await Promise.all([consulta("titulo"), consulta("descricao")])
  if (noTitulo.error) throw noTitulo.error
  if (noTexto.error) throw noTexto.error

  const candidatas = new Map<string, LinhaTarefa>()
  for (const t of [...(noTitulo.data ?? []), ...(noTexto.data ?? [])] as LinhaTarefa[]) candidatas.set(t.id, t)

  const aberta = (t: LinhaTarefa) => t.status !== "CONCLUIDA" && t.status !== "CANCELADA"
  const peloTitulo = (t: LinhaTarefa) => textoCombina(t.titulo, termos)
  const achadas = [...candidatas.values()]
    .filter((t) => tarefaCombina(t, termos))
    // Primeiro a que tem tudo no título (é o cliente), depois as abertas,
    // e dentro de cada grupo a mais recente.
    .sort(
      (a, b) =>
        Number(peloTitulo(b)) - Number(peloTitulo(a)) ||
        Number(aberta(b)) - Number(aberta(a)) ||
        b.data.localeCompare(a.data)
    )
    .slice(0, MAX_TAREFAS)
  if (achadas.length === 0) return []

  // Onde cada uma está agora: a primeira atribuição em aberto.
  const { data: atribuicoes } = await supabase
    .from("tarefa_atribuicoes")
    .select("tarefa_id, setor, etapa")
    .in(
      "tarefa_id",
      achadas.map((t) => t.id)
    )
    .is("fim_em", null)
  const lugarDe = new Map<string, { setor: string; etapa: string | null }>()
  for (const a of atribuicoes ?? []) if (!lugarDe.has(a.tarefa_id)) lugarDe.set(a.tarefa_id, a)

  return achadas.map((t) => {
    const onde = lugarDe.get(t.id)
    const setor = isTimeTarefa(onde?.setor) ? onde.setor : isTimeTarefa(t.setor) ? t.setor : null
    const lugar = !aberta(t)
      ? "Concluída"
      : onde && isTimeTarefa(onde.setor)
        ? nomeDoLugarNoHistorico(onde.setor, onde.etapa)
        : setor
          ? nomeDoLugarNoHistorico(setor, null)
          : (t.pasta ?? "Sem time")
    return {
      id: t.id,
      titulo: t.titulo,
      descricao: t.descricao,
      tipo: t.tipo,
      setor,
      lugar,
      aberta: aberta(t),
      data: t.data,
      trecho: trechoDaBusca({ ...t, descricao: semSenha(t.descricao) }, termos, 60),
    }
  })
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

  const q = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 80)
  const termos = termosDaBusca(q)
  if (q.trim().length < 2 || termos.length === 0) {
    return NextResponse.json({ clientes: [], tarefas: [] })
  }

  try {
    const escritorio = await idsDoEscritorio()
    const [clientes, tarefas] = await Promise.all([buscarClientes(escritorio, termos), buscarTarefas(escritorio, termos)])
    return NextResponse.json({ clientes, tarefas })
  } catch (error) {
    console.error("Busca error:", error)
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 })
  }
}
