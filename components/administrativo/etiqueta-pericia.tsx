"use client"

import { useState } from "react"
import { Check, ChevronDown, Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"

import {
  FormularioDataPericia,
  classesCaixa,
  periciaPassou,
  textoDataPericia,
  useMenu,
  type Alinhamento,
} from "./data-pericia"
import { TOM_PERICIA } from "./paleta"
import { formatarData, type GravarPericia } from "./tipos"
import {
  PERICIA_LABEL,
  SITUACOES_PERICIA,
  isSituacaoPericia,
  periciaSugerida,
  type SituacaoPericia,
} from "@/lib/domain/processo"

/**
 * No auxílio-doença a etiqueta é a informação principal da linha, não
 * um detalhe da ficha — por isso ela é também o controle: clicar na
 * etiqueta troca a etiqueta, sem abrir o cliente.
 *
 * **"Perícia marcada" pede a data** (pedido do Zeca, 11/12/2026). A
 * etiqueta só passa a "marcada" quando a data é salva: marcada sem data
 * deixaria a pergunta do dia — para quando? — sem resposta. Com a data,
 * o selo mostra a própria data no lugar das palavras.
 */

export function EtiquetaPericia({
  valor,
  status,
  dataPericia,
  onGravar,
  alinhar = "esquerda",
}: {
  valor: string | null
  status: string | null
  dataPericia: string | null
  onGravar: GravarPericia
  alinhar?: Alinhamento
}) {
  const { aberto, setAberto, ref } = useMenu()
  const [passo, setPasso] = useState<"etiqueta" | "data">("etiqueta")
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  // Sem etiqueta gravada, a sugestão vinda do status é melhor que um
  // vazio: a fila existe para dizer qual é a próxima ação.
  const atual: SituacaoPericia = isSituacaoPericia(valor)
    ? valor
    : periciaSugerida(status ?? "")
  const deduzida = !isSituacaoPericia(valor)
  const comData = atual === "PERICIA_MARCADA" && dataPericia
  const passou = comData && periciaPassou(dataPericia)

  function abrirOuFechar() {
    setErro(null)
    setPasso("etiqueta")
    setAberto((v) => !v)
  }

  async function escolher(situacao: SituacaoPericia) {
    if (situacao === "PERICIA_MARCADA") {
      setErro(null)
      setPasso("data")
      return
    }
    setSalvando(true)
    setErro(null)
    const falha = await onGravar({ situacaoPericia: situacao })
    setSalvando(false)
    if (falha) setErro(falha)
    else setAberto(false)
  }

  async function marcar(data: string) {
    const falha = await onGravar({ situacaoPericia: "PERICIA_MARCADA", dataPericia: data })
    if (!falha) setAberto(false)
    return falha
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          abrirOuFechar()
        }}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label={
          comData
            ? `Perícia marcada para ${formatarData(dataPericia)}. Trocar`
            : `${PERICIA_LABEL[atual]}. Trocar a situação da perícia`
        }
        title={
          comData
            ? `Perícia marcada para ${formatarData(dataPericia)}${passou ? " — já passou" : ""}`
            : deduzida
              ? "Etiqueta sugerida pelo status — clique para confirmar ou trocar"
              : "Trocar situação da perícia"
        }
        className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-1"
      >
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs leading-none font-bold tracking-wide uppercase ring-1 ring-inset",
            passou ? "bg-muted text-muted-foreground ring-border" : TOM_PERICIA[atual],
            deduzida && "opacity-75"
          )}
        >
          {salvando ? <Loader2 size={12} className="animate-spin" /> : null}
          {comData ? (
            <span className="tabular-nums">Perícia {textoDataPericia(dataPericia)}</span>
          ) : (
            PERICIA_LABEL[atual]
          )}
          <ChevronDown size={12} strokeWidth={2.5} aria-hidden />
        </span>
      </button>

      {aberto && passo === "etiqueta" ? (
        <div role="menu" onClick={(e) => e.stopPropagation()} className={cn(classesCaixa(alinhar), "w-56")}>
          {SITUACOES_PERICIA.map((situacao) => (
            <button
              key={situacao}
              type="button"
              role="menuitem"
              disabled={salvando}
              onClick={() => escolher(situacao)}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-60"
            >
              <span
                aria-hidden
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  situacao === "MARCAR_PERICIA" && "bg-red-500",
                  situacao === "PERICIA_MARCADA" && "bg-blue-500",
                  situacao === "PRORROGACAO" && "bg-violet-500"
                )}
              />
              <span className="flex-1">
                {situacao === "PERICIA_MARCADA" ? "Perícia marcada…" : PERICIA_LABEL[situacao]}
              </span>
              {situacao === atual && !deduzida ? <Check size={14} strokeWidth={2.5} aria-hidden /> : null}
            </button>
          ))}
          {erro ? (
            <p role="alert" className="px-2.5 pt-1 pb-1.5 text-xs leading-snug text-destructive">
              {erro}
            </p>
          ) : null}
        </div>
      ) : null}

      {aberto && passo === "data" ? (
        <div role="dialog" aria-label="Data da perícia marcada" className={classesCaixa(alinhar)}>
          <FormularioDataPericia
            inicial={dataPericia}
            onSalvar={marcar}
            onVoltar={() => setPasso("etiqueta")}
            rotuloVoltar="Voltar"
          />
        </div>
      ) : null}
    </div>
  )
}
