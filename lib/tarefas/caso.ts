import "server-only"

import { supabase } from "@/lib/supabase/server"
import type { CurrentUser } from "@/lib/auth"
import { idsDoEscritorio } from "@/lib/escritorio"
import { cifrar, decifrar } from "@/lib/seguranca/cofre"
import {
  camposParaGravar,
  cpfDigitos,
  dataISO,
  ehLinkDoDrive,
  linkDoDriveNoTexto,
  listaDeCampos,
  montarHistorico,
  type AcaoHistorico,
  type CampoTese,
  type CamposTese,
  type LinhaAtividade,
  type TeseDoCaso,
  type TipoEventoTarefa,
} from "@/lib/domain/tarefa"

/**
 * A tarefa aberta, do jeito que o painel mostra: a Tese do Caso no
 * alto, o que se sabe do caso (relatos, link do Drive, comentários da
 * equipe) e o histórico completo, com quem fez e quando.
 *
 * Fica fora de lib/tarefas/servico.ts de propósito: aqui não se mexe
 * no fluxo, só se lê e se anota.
 */

export type Resultado = { status: number; corpo: Record<string, unknown> }
const erro = (status: number, mensagem: string): Resultado => ({ status, corpo: { error: mensagem } })

export type Comentario = {
  id: string
  texto: string
  criadoEm: string
  editadoEm: string | null
  autor: { id: string; name: string } | null
}

/**
 * Grava uma linha no histórico. Falhar aqui não desfaz o que já
 * aconteceu — a mudança valeu; só o registro dela se perdeu, e isso
 * vai para o log em vez de virar erro na tela.
 */
export async function registrarEvento(
  tarefaId: string,
  tipo: TipoEventoTarefa,
  autorId: string | null,
  extra: { texto?: string | null; statusDe?: string | null; statusPara?: string | null } = {}
) {
  const { error } = await supabase.from("eventos_tarefa").insert({
    tarefa_id: tarefaId,
    tipo,
    autor_id: autorId,
    texto: extra.texto ?? null,
    status_de: extra.statusDe ?? null,
    status_para: extra.statusPara ?? null,
  })
  if (error) console.error(`Evento ${tipo} não gravado:`, error.message)
}

async function tarefaDoEscritorio(id: string) {
  const { data, error } = await supabase
    .from("tarefas")
    .select("id, titulo, tipo, status, descricao, link_drive, tarefa_pai_id")
    .eq("id", id)
    .in("user_id", await idsDoEscritorio())
    .maybeSingle()
  if (error) throw error
  return data
}

async function nomesDe(ids: (string | null)[]) {
  const unicos = [...new Set(ids.filter((x): x is string => Boolean(x)))]
  if (!unicos.length) return new Map<string, string>()
  const { data } = await supabase.from("users").select("id, name").in("id", unicos)
  return new Map((data ?? []).map((u) => [u.id as string, u.name as string]))
}

function teseDaLinha(t: Record<string, unknown> | null): TeseDoCaso | null {
  if (!t) return null
  return {
    nome: (t.nome as string) ?? null,
    dataNascimento: (t.data_nascimento as string) ?? null,
    cpf: (t.cpf as string) ?? null,
    senhaInss: t.senha_inss ? decifrar(t.senha_inss as string) : null,
    tese: (t.tese as string) ?? null,
    registradaEm: t.registrada_em as string,
    atualizadaEm: t.atualizada_em as string,
  }
}

// ── O painel ──────────────────────────────────────────────

export async function painelDaTarefa(id: string): Promise<Resultado> {
  const tarefa = await tarefaDoEscritorio(id)
  if (!tarefa) return erro(404, "Tarefa não encontrada")

  // As dúvidas antigas (de antes do comentário) continuam valendo: o
  // histórico da mãe alcança os eventos delas, e as em aberto aparecem.
  const { data: filhas } = await supabase
    .from("tarefas")
    .select("id, titulo, status, resposta, created_at, responsavel:users!tarefas_responsavel_id_fkey(id, name)")
    .eq("tarefa_pai_id", id)
    .in("user_id", await idsDoEscritorio())
  const duvidas = filhas ?? []
  const alvos = [id, ...duvidas.map((d) => d.id as string)]

  const [atividades, comentarios, tese, pai] = await Promise.all([
    supabase
      .from("atividades_tarefa")
      .select("tarefa_id, autor_id, em, tipo, setor, etapa, responsavel_id, texto, status_de, status_para")
      .in("tarefa_id", alvos)
      .order("em", { ascending: true })
      .limit(2000),
    supabase
      .from("comentarios_tarefa")
      .select("id, texto, criado_em, editado_em, autor_id")
      .eq("tarefa_id", id)
      .is("excluido_em", null)
      .order("criado_em", { ascending: true }),
    supabase.from("teses_caso").select("*").eq("tarefa_id", id).maybeSingle(),
    tarefa.tarefa_pai_id
      ? supabase.from("tarefas").select("id, titulo").eq("id", tarefa.tarefa_pai_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  for (const r of [atividades, comentarios, tese]) if (r.error) throw r.error

  const linhas = atividades.data ?? []
  const nomes = await nomesDe([
    ...linhas.flatMap((l) => [l.autor_id, l.responsavel_id]),
    ...(comentarios.data ?? []).map((c) => c.autor_id),
  ])
  const nomeDe = (uid: string | null) => (uid ? nomes.get(uid) ?? "Alguém que saiu do escritório" : "Sistema")

  // Evento de uma dúvida filha diz de qual dúvida veio: fingir que
  // aconteceu na mãe confundiria quem lê.
  const titulos = new Map(duvidas.map((d) => [d.id as string, d.titulo as string]))
  const daTarefa = linhas.filter((l) => l.tarefa_id === id)
  const dasDuvidas = linhas.filter((l) => l.tarefa_id !== id)
  const paraLinha = (l: (typeof linhas)[number]): LinhaAtividade => ({
    autorId: l.autor_id,
    em: l.em,
    tipo: l.tipo,
    setor: l.setor,
    etapa: l.etapa,
    responsavelId: l.responsavel_id,
    texto: l.texto,
    statusDe: l.status_de,
    statusPara: l.status_para,
  })
  const acoes: (AcaoHistorico & { autor: string; daDuvida?: string })[] = [
    ...montarHistorico(daTarefa.map(paraLinha), nomeDe).map((a) => ({ ...a, autor: nomeDe(a.autorId) })),
    ...[...new Set(dasDuvidas.map((l) => l.tarefa_id as string))].flatMap((duvidaId) =>
      montarHistorico(dasDuvidas.filter((l) => l.tarefa_id === duvidaId).map(paraLinha), nomeDe).map((a) => ({
        ...a,
        // A dúvida nasce e entra no fluxo como tarefa própria; no
        // histórico da mãe só interessa o que se perguntou e respondeu.
        frases: a.frases.filter((f) => f !== "criou a tarefa" && !f.startsWith("pôs em")),
        chave: `${duvidaId}:${a.chave}`,
        autor: nomeDe(a.autorId),
        daDuvida: titulos.get(duvidaId) ?? "",
      }))
    ).filter((a) => a.frases.length),
  ].sort((a, b) => Date.parse(b.em) - Date.parse(a.em))

  return {
    status: 200,
    corpo: {
      tese: teseDaLinha(tese.data),
      linkDrive: tarefa.link_drive ?? linkDoDriveNoTexto(tarefa.descricao),
      linkDriveGravado: Boolean(tarefa.link_drive),
      comentarios: (comentarios.data ?? []).map(
        (c): Comentario => ({
          id: c.id,
          texto: c.texto,
          criadoEm: c.criado_em,
          editadoEm: c.editado_em,
          autor: c.autor_id ? { id: c.autor_id, name: nomeDe(c.autor_id) } : null,
        })
      ),
      acoes,
      duvidasAbertas: duvidas
        .filter((d) => !d.resposta && d.status !== "CANCELADA" && d.status !== "CONCLUIDA")
        .map((d) => ({
          id: d.id,
          titulo: d.titulo,
          criadoEm: d.created_at,
          responsavel: (d.responsavel as unknown as { id: string; name: string } | null) ?? null,
        })),
      tarefaPai: pai.data ?? null,
    },
  }
}

// ── Comentários ───────────────────────────────────────────

const LIMITE_COMENTARIO = 4000

function textoValido(texto: unknown): string | null {
  if (typeof texto !== "string") return null
  const t = texto.trim()
  return t.length >= 1 && t.length <= LIMITE_COMENTARIO ? t : null
}

export async function comentar(user: CurrentUser, id: string, texto: unknown): Promise<Resultado> {
  const t = textoValido(texto)
  if (!t) return erro(400, `Escreva o comentário (até ${LIMITE_COMENTARIO} caracteres).`)
  if (!(await tarefaDoEscritorio(id))) return erro(404, "Tarefa não encontrada")

  const { data, error } = await supabase
    .from("comentarios_tarefa")
    .insert({ tarefa_id: id, autor_id: user.id, texto: t })
    .select("id, texto, criado_em, editado_em")
    .single()
  if (error) throw error
  await registrarEvento(id, "COMENTARIO", user.id)
  return {
    status: 201,
    corpo: {
      comentario: {
        id: data.id,
        texto: data.texto,
        criadoEm: data.criado_em,
        editadoEm: data.editado_em,
        autor: { id: user.id, name: user.name },
      } satisfies Comentario,
    },
  }
}

/** Só quem escreveu edita ou exclui o próprio comentário. */
async function comentarioDeQuem(user: CurrentUser, id: string, comentarioId: string) {
  if (!(await tarefaDoEscritorio(id))) return erro(404, "Tarefa não encontrada")
  const { data, error } = await supabase
    .from("comentarios_tarefa")
    .select("id, autor_id, texto")
    .eq("id", comentarioId)
    .eq("tarefa_id", id)
    .is("excluido_em", null)
    .maybeSingle()
  if (error) throw error
  if (!data) return erro(404, "Comentário não encontrado")
  if (data.autor_id !== user.id) return erro(403, "Só quem escreveu o comentário pode mudar ou excluir.")
  return data
}

export async function editarComentario(
  user: CurrentUser,
  id: string,
  comentarioId: string,
  texto: unknown
): Promise<Resultado> {
  const t = textoValido(texto)
  if (!t) return erro(400, `Escreva o comentário (até ${LIMITE_COMENTARIO} caracteres).`)
  const c = await comentarioDeQuem(user, id, comentarioId)
  if ("status" in c) return c
  if (c.texto === t) return { status: 200, corpo: { mudou: false } }

  const { error } = await supabase
    .from("comentarios_tarefa")
    .update({ texto: t, editado_em: new Date().toISOString() })
    .eq("id", comentarioId)
  if (error) throw error
  await registrarEvento(id, "COMENTARIO_EDITADO", user.id)
  return { status: 200, corpo: { mudou: true } }
}

export async function excluirComentario(user: CurrentUser, id: string, comentarioId: string): Promise<Resultado> {
  const c = await comentarioDeQuem(user, id, comentarioId)
  if ("status" in c) return c
  const { error } = await supabase
    .from("comentarios_tarefa")
    .update({ excluido_em: new Date().toISOString(), excluido_por: user.id })
    .eq("id", comentarioId)
  if (error) throw error
  await registrarEvento(id, "COMENTARIO_EXCLUIDO", user.id)
  return { status: 200, corpo: { excluido: true } }
}

// ── Tese do Caso (só o Claude, pelo conector) ─────────────

export type PedidoTese = CamposTese & { linkDrive?: string | null }

export async function gravarTese(
  user: CurrentUser,
  id: string,
  pedido: PedidoTese,
  corrigir = false
): Promise<Resultado> {
  const tarefa = await tarefaDoEscritorio(id)
  if (!tarefa) return erro(404, "Tarefa não encontrada")

  // Normaliza antes de comparar: "123.456.789-09" e "12345678909" são o
  // mesmo CPF, e não podem contar como correção.
  const normal: CamposTese = { ...pedido }
  if (pedido.cpf) {
    normal.cpf = cpfDigitos(pedido.cpf)
    if (!normal.cpf) return erro(400, "CPF precisa ter 11 dígitos.")
  }
  if (pedido.dataNascimento) {
    normal.dataNascimento = dataISO(pedido.dataNascimento)
    if (!normal.dataNascimento) return erro(400, "Data de nascimento inválida (use dd/mm/aaaa).")
  }

  const { data: linha, error: erroLeitura } = await supabase
    .from("teses_caso")
    .select("*")
    .eq("tarefa_id", id)
    .maybeSingle()
  if (erroLeitura) throw erroLeitura
  const atual = teseDaLinha(linha)

  const { gravar, recusados } = camposParaGravar(atual, normal, corrigir)

  const COLUNA: Record<CampoTese, string> = {
    nome: "nome",
    dataNascimento: "data_nascimento",
    cpf: "cpf",
    senhaInss: "senha_inss",
    tese: "tese",
  }
  const agora = new Date().toISOString()
  if (gravar.length) {
    const valores: Record<string, unknown> = { atualizada_em: agora, atualizada_por: user.id }
    for (const campo of gravar) {
      const v = normal[campo]!.trim()
      valores[COLUNA[campo]] = campo === "senhaInss" ? cifrar(v) : v
    }
    const { error } = linha
      ? await supabase.from("teses_caso").update(valores).eq("tarefa_id", id)
      : await supabase.from("teses_caso").insert({ tarefa_id: id, registrada_por: user.id, registrada_em: agora, ...valores })
    if (error) throw error
    // O histórico diz o que foi escrito, nunca o valor: a senha não
    // pode aparecer numa linha do tempo que a equipe inteira lê.
    await registrarEvento(id, "TESE_REGISTRADA", user.id, {
      texto: `${listaDeCampos(gravar)}${corrigir && atual ? " (correção)" : ""}`,
    })
  }

  // O link do Drive não é pétreo: a equipe também põe e troca.
  let linkGravado = false
  if (pedido.linkDrive?.trim() && pedido.linkDrive.trim() !== tarefa.link_drive) {
    const r = await gravarLinkDrive(user, id, pedido.linkDrive)
    if (r.status !== 200) return r
    linkGravado = true
  }

  return {
    status: 200,
    corpo: {
      gravados: gravar,
      recusados,
      linkDrive: linkGravado,
      aviso: recusados.length
        ? `Já preenchido e não mudou: ${listaDeCampos(recusados)}. A Tese do Caso é pétrea — para corrigir, peça com corrigir: true.`
        : undefined,
    },
  }
}

export async function gravarLinkDrive(user: CurrentUser, id: string, link: string | null): Promise<Resultado> {
  const valor = link?.trim() || null
  if (valor && !ehLinkDoDrive(valor)) return erro(400, "O link precisa ser do Google Drive (https://drive.google.com/…).")
  const { data, error } = await supabase
    .from("tarefas")
    .update({ link_drive: valor })
    .eq("id", id)
    .in("user_id", await idsDoEscritorio())
    .select("id")
    .maybeSingle()
  if (error) throw error
  if (!data) return erro(404, "Tarefa não encontrada")
  await registrarEvento(id, "TAREFA_EDITADA", user.id, {
    texto: valor ? "o link do Drive" : "o link do Drive (apagado)",
  })
  return { status: 200, corpo: { linkDrive: valor } }
}
