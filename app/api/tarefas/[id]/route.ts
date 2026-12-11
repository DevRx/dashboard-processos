import { NextRequest, NextResponse } from "next/server"
import { supabase } from "@/lib/supabase/server"
import { TarefaSchema, TarefaPatchSchema } from "@/lib/validators"
import { getCurrentUser } from "@/lib/auth"
import { toCamelCase, toSnakeCase } from "@/lib/utils"
import { idsDoEscritorio } from "@/lib/escritorio"
import { analiseDaTarefa, descreverEdicao, etapaDaTarefa, textoComAnalise } from "@/lib/domain/tarefa"
import { registrarEvento } from "@/lib/tarefas/caso"
import { faltaMigration, fluxoDisponivel, garantirNoFluxo } from "@/lib/fluxo/servidor"
import { tarefaComoFicou } from "@/lib/tarefas/servico"

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
    }

    const { id } = await params

    const { data: tarefa, error } = await supabase
      .from("tarefas")
      .select("*, processo:processos(beneficio, numero)")
      .eq("id", id)
      .in("user_id", await idsDoEscritorio())
      .single()

    if (error || !tarefa) {
      return NextResponse.json(
        { error: "Tarefa não encontrada" },
        { status: 404 }
      )
    }

    return NextResponse.json(
      { tarefa: toCamelCase(tarefa) },
      { status: 200 }
    )
  } catch (error) {
    console.error("Get tarefa error:", error)
    return NextResponse.json(
      { error: "Erro interno do servidor" },
      { status: 500 }
    )
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
    }

    const { id } = await params
    const body = await request.json()

    const validatedFields = TarefaSchema.safeParse(body)

    if (!validatedFields.success) {
      const firstIssue = validatedFields.error.issues[0]
      return NextResponse.json(
        { error: firstIssue?.message || "Dados inválidos" },
        { status: 400 }
      )
    }

    const doEscritorio = await idsDoEscritorio()
    const { data: antes } = await supabase
      .from("tarefas")
      .select("titulo, descricao, data, hora, status, prioridade, setor, responsavel_id, pasta")
      .eq("id", id)
      .in("user_id", doEscritorio)
      .maybeSingle()
    if (!antes) {
      return NextResponse.json({ error: "Tarefa não encontrada" }, { status: 404 })
    }

    // A análise do Claude faz parte da Tese do Caso: é pétrea. Editar o
    // texto da tarefa não a apaga nem a muda — o bloco volta como era.
    const campos = { ...validatedFields.data }
    const analise = analiseDaTarefa(antes.descricao)
    if (analise && campos.descricao !== undefined) {
      campos.descricao = textoComAnalise(campos.descricao, analise)
    }

    const { data: tarefa, error } = await supabase
      .from("tarefas")
      .update(toSnakeCase(campos))
      .eq("id", id)
      .in("user_id", doEscritorio)
      .select()
      .single()

    if (error || !tarefa) {
      console.error("Update tarefa error:", error)
      return NextResponse.json(
        { error: "Erro interno do servidor" },
        { status: 500 }
      )
    }

    // O histórico guarda o que mudou e quem mudou (não o conteúdo).
    const editado = descreverEdicao(
      { ...toCamelCase(antes), responsavelId: antes.responsavel_id },
      campos
    )
    if (editado) await registrarEvento(id, "TAREFA_EDITADA", user.id, { texto: editado })
    if (campos.status && campos.status !== antes.status) {
      await registrarEvento(id, "STATUS_ALTERADO", user.id, { statusDe: antes.status, statusPara: campos.status })
    }

    return NextResponse.json(
      { message: "Tarefa atualizada com sucesso", tarefa: toCamelCase(tarefa) },
      { status: 200 }
    )
  } catch (error) {
    console.error("Update tarefa error:", error)
    return NextResponse.json(
      { error: "Erro interno do servidor" },
      { status: 500 }
    )
  }
}

/**
 * Edição pontual, usada pelo quadro de tarefas: trocar setor, passar
 * para outro responsável, mudar o status. O PUT acima continua sendo o
 * caminho do formulário completo.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
    }

    const { id } = await params
    const parsed = TarefaPatchSchema.safeParse(await request.json())

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
        { status: 400 }
      )
    }

    const doEscritorio = await idsDoEscritorio()

    // Como estava antes de escrever: é a metade do evento que deixa de
    // existir depois do UPDATE. Desde 11/12/2026 toda mudança vira
    // histórico (time, responsável, prioridade, link do Drive), não só
    // o status — é o que vai dizer quem fez o quê na semana.
    const { data: anterior } = await supabase
      .from("tarefas")
      .select("status, setor, responsavel_id, prioridade, pasta, link_drive")
      .eq("id", id)
      .in("user_id", doEscritorio)
      .maybeSingle()
    const statusAntes: string | null = anterior?.status ?? null

    const { data: tarefa, error } = await supabase
      .from("tarefas")
      .update(toSnakeCase(parsed.data))
      .eq("id", id)
      .in("user_id", doEscritorio)
      .select("*, responsavel:users!tarefas_responsavel_id_fkey(id, name)")
      .maybeSingle()

    if (error || !tarefa) {
      console.error("Patch tarefa error:", error?.message)
      return NextResponse.json(
        { error: "Tarefa não encontrada" },
        { status: 404 }
      )
    }

    // Status que não mudou não é evento: marcar "concluída" numa tarefa
    // já concluída encheria o histórico de linhas que não aconteceram.
    if (parsed.data.status !== undefined && parsed.data.status !== statusAntes) {
      const { error: erroEvento } = await supabase
        .from("eventos_tarefa")
        .insert({
          tarefa_id: id,
          tipo: "STATUS_ALTERADO",
          autor_id: user.id,
          status_de: statusAntes,
          status_para: parsed.data.status,
        })

      // A edição valeu; o registro dela não. Não vira 500: devolver
      // erro aqui faria a tela desfazer uma mudança que o banco já tem.
      if (erroEvento) {
        console.error("Evento de status não gravado:", erroEvento.message)
      }
    }

    if (anterior) {
      const { status: _status, ...semStatus } = parsed.data
      void _status
      const editado = descreverEdicao(
        {
          setor: anterior.setor,
          responsavelId: anterior.responsavel_id,
          prioridade: anterior.prioridade,
          pasta: anterior.pasta,
          linkDrive: anterior.link_drive,
        },
        semStatus,
        () => (tarefa.responsavel as { name?: string } | null)?.name ?? "outra pessoa"
      )
      if (editado) await registrarEvento(id, "TAREFA_EDITADA", user.id, { texto: editado })
    }

    // Trocar o time por aqui (o menu do quadro geral) numa tarefa que
    // ainda seguia a pasta do TickTick: ela entra no fluxo já no time
    // escolhido. Se já estava no fluxo, o gatilho do banco levou as
    // partes abertas para o time novo.
    if (parsed.data.setor && (await fluxoDisponivel())) {
      try {
        await garantirNoFluxo({ id, setor: parsed.data.setor }, user.id, [
          {
            setor: parsed.data.setor,
            etapa: etapaDaTarefa({ setor: parsed.data.setor, pasta: tarefa.pasta, titulo: tarefa.titulo }),
            responsavelId: tarefa.responsavel_id ?? null,
          },
        ])
      } catch (erroFluxo) {
        const e = erroFluxo as { code?: string; message?: string }
        if (!faltaMigration(e)) console.error("Troca de time no fluxo:", e.message)
      }
    }

    // Volta com as partes do fluxo: a tela troca só este cartão, em vez
    // de recarregar a lista inteira depois de cada edição.
    const completa = await tarefaComoFicou(id).catch(() => null)
    return NextResponse.json({ tarefa: completa ?? toCamelCase(tarefa) }, { status: 200 })
  } catch (error) {
    console.error("Patch tarefa error:", error)
    return NextResponse.json(
      { error: "Erro interno do servidor" },
      { status: 500 }
    )
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
    }

    const { id } = await params

    const { error } = await supabase
      .from("tarefas")
      .delete()
      .eq("id", id)
      .in("user_id", await idsDoEscritorio())

    if (error) {
      console.error("Delete tarefa error:", error)
      return NextResponse.json(
        { error: "Erro interno do servidor" },
        { status: 500 }
      )
    }

    return NextResponse.json(
      { message: "Tarefa excluída com sucesso" },
      { status: 200 }
    )
  } catch (error) {
    console.error("Delete tarefa error:", error)
    return NextResponse.json(
      { error: "Erro interno do servidor" },
      { status: 500 }
    )
  }
}
