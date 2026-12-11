import { NextRequest, NextResponse } from "next/server"

import { getCurrentUser } from "@/lib/auth"
import { painelDaTarefa } from "@/lib/tarefas/caso"

/**
 * Tudo o que o painel da tarefa mostra, numa ida só: a Tese do Caso,
 * o link do Drive, os comentários da equipe e o histórico completo
 * (quem fez o quê, e quando). Ver lib/tarefas/caso.ts.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

    const { id } = await params
    const r = await painelDaTarefa(id)
    // `eu`: a tela mostra editar e excluir só nos comentários de quem está logado.
    const corpo = r.status === 200 ? { ...r.corpo, eu: user.id } : r.corpo
    return NextResponse.json(corpo, { status: r.status, headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("Painel da tarefa error:", error)
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 })
  }
}
