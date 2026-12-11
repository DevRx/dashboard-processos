import { timingSafeEqual } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { rodarRotinaDjen } from "@/lib/intimacoes/rotina"

/**
 * Rotina automática: busca o DJEN e abre as tarefas dos prazos, sem
 * ninguém clicar.
 *
 * Acionada por agendador externo. Os dois que usamos falam diferente,
 * então a rota aceita as duas formas — e é por isso que ela ficou um
 * ano devolvendo 401 em produção:
 *
 * - `x-cron-secret: <DJEN_CRON_SECRET>` — o launchd da máquina do
 *   escritório e os scripts locais, que podem mandar header próprio.
 * - `Authorization: Bearer <segredo>` — o ÚNICO jeito que o Vercel
 *   Cron sabe mandar. Não há como configurar header customizado em
 *   `vercel.json`; sem aceitar o Bearer, o cron da Vercel nunca entra.
 *
 * O segredo pode vir em `CRON_SECRET` (nome fixo que a Vercel usa ao
 * montar o Bearer) ou em `DJEN_CRON_SECRET` (o nosso). Qualquer uma
 * das duas serve, e as duas juntas também — assim ninguém precisa
 * lembrar qual nome vai em qual lugar.
 *
 * Sem nenhuma delas a rota fica indisponível em vez de liberar
 * acesso: falha fechada.
 *
 * Rodar mais de uma vez no dia não faz mal — a trava é o `djen_id`
 * único por usuário, e tarefa só nasce de intimação que ainda não tem
 * uma. Isso também é o que permite agendar com folga: se a máquina
 * estava desligada às 8h, a passada das 13h faz o mesmo serviço.
 *
 * O trabalho em si mora em lib/intimacoes/rotina.ts — o conector do
 * Claude (ferramenta `sincronizar_djen`) chama o mesmo quando a rotina
 * de saúde vê que o cron não passou no dia.
 */

/** Compara sem vazar por tempo; tamanhos diferentes já não batem. */
function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

function autorizado(request: NextRequest): boolean {
  const aceitos = [process.env.DJEN_CRON_SECRET, process.env.CRON_SECRET]
    .map((s) => s?.trim())
    .filter((s): s is string => Boolean(s))

  if (aceitos.length === 0) return false

  const noHeader = request.headers.get("x-cron-secret")?.trim()
  if (noHeader && aceitos.some((s) => iguais(noHeader, s))) return true

  const bearer = request.headers.get("authorization")?.trim()
  if (bearer?.toLowerCase().startsWith("bearer ")) {
    const valor = bearer.slice(7).trim()
    if (valor && aceitos.some((s) => iguais(valor, s))) return true
  }

  return false
}

async function executar(request: NextRequest) {
  if (!autorizado(request)) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  }

  const resultado = await rodarRotinaDjen("cron")
  if (!resultado.ok) {
    const status = /DJEN_CRON_USER_EMAIL/.test(resultado.motivo) ? 500 : 502
    return NextResponse.json({ error: resultado.motivo }, { status })
  }

  console.log(`[cron djen] ${resultado.novas} nova(s), ${resultado.tarefasCriadas} tarefa(s)`)
  return NextResponse.json(resultado, { status: 200 })
}

/** GET porque é o método que os agendadores mandam por padrão. */
export async function GET(request: NextRequest) {
  return executar(request)
}

export async function POST(request: NextRequest) {
  return executar(request)
}
