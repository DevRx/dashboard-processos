import { NextRequest, NextResponse } from "next/server"

import { getCurrentUser } from "@/lib/auth"
import { comentar } from "@/lib/tarefas/caso"

/**
 * Comentar na tarefa. O comentário é da própria tarefa — não abre
 * subtarefa nem entra no quadro, como a dúvida fazia.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

    const { id } = await params
    const corpo = await request.json().catch(() => ({}))
    const r = await comentar(user, id, corpo?.texto)
    return NextResponse.json(r.corpo, { status: r.status })
  } catch (error) {
    console.error("Comentar error:", error)
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 })
  }
}
