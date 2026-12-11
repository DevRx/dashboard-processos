import { NextRequest, NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { PericiaSchema, gravarPericiaDoCliente } from "@/lib/processos/pericia"

/**
 * Perícia de um cliente que aparece no Administrativo só pelo
 * benefício do cadastro, sem requerimento aberto no sistema. Marcar a
 * perícia abre o requerimento administrativo dele, já com ela — ver
 * gravarPericiaDoCliente.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
    }

    const { id } = await params
    const parsed = PericiaSchema.safeParse(await request.json().catch(() => null))

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Perícia inválida" },
        { status: 400 }
      )
    }

    const r = await gravarPericiaDoCliente(id, user.id, parsed.data)
    if (!r.ok) return NextResponse.json({ error: r.erro }, { status: r.status })

    return NextResponse.json(
      { processoId: r.processoId, situacaoPericia: r.situacaoPericia, dataPericia: r.dataPericia },
      { status: 200 }
    )
  } catch (error) {
    console.error("Perícia do cliente error:", error)
    return NextResponse.json(
      { error: "Erro interno do servidor" },
      { status: 500 }
    )
  }
}
