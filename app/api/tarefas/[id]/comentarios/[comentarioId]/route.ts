import { NextRequest, NextResponse } from "next/server"

import { getCurrentUser } from "@/lib/auth"
import { editarComentario, excluirComentario } from "@/lib/tarefas/caso"

type Params = { params: Promise<{ id: string; comentarioId: string }> }

/** Editar o próprio comentário. A edição fica no histórico. */
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

    const { id, comentarioId } = await params
    const corpo = await request.json().catch(() => ({}))
    const r = await editarComentario(user, id, comentarioId, corpo?.texto)
    return NextResponse.json(r.corpo, { status: r.status })
  } catch (error) {
    console.error("Editar comentário error:", error)
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 })
  }
}

/** Excluir o próprio comentário: some da tela, o histórico guarda que houve. */
export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

    const { id, comentarioId } = await params
    const r = await excluirComentario(user, id, comentarioId)
    return NextResponse.json(r.corpo, { status: r.status })
  } catch (error) {
    console.error("Excluir comentário error:", error)
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 })
  }
}
