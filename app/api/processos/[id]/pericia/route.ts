import { NextRequest, NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { PericiaSchema, gravarPericia } from "@/lib/processos/pericia"

/**
 * Perícia de um processo, trocada direto na fila do Administrativo:
 * a etiqueta do auxílio-doença e/ou a data da perícia (auxílio-doença
 * e BPC do deficiente). `situacaoPericia: null` tira a etiqueta.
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
    const parsed = PericiaSchema.safeParse(await request.json().catch(() => null))

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Perícia inválida" },
        { status: 400 }
      )
    }

    const r = await gravarPericia(id, parsed.data)
    if (!r.ok) return NextResponse.json({ error: r.erro }, { status: r.status })

    return NextResponse.json(
      { processoId: r.processoId, situacaoPericia: r.situacaoPericia, dataPericia: r.dataPericia },
      { status: 200 }
    )
  } catch (error) {
    console.error("Update perícia error:", error)
    return NextResponse.json(
      { error: "Erro interno do servidor" },
      { status: 500 }
    )
  }
}
