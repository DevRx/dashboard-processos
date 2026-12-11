"use client"

import { useEffect, useId, useRef, useState } from "react"
import { CalendarDays, Loader2, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { formatarData, formatarDataCurta, hojeIso, type GravarPericia } from "./tipos"

/**
 * A data da perícia na fila do Administrativo.
 *
 * Mora em dois lugares com o mesmo formulário:
 *
 * - **BPC do deficiente**: o escritório agenda a perícia logo depois do
 *   protocolo, então todo BPC tem uma — a data é a informação principal
 *   do cartão, no lugar onde o auxílio-doença tem a etiqueta.
 * - **Auxílio-doença**: escolher "Perícia marcada" na etiqueta abre o
 *   mesmo formulário (ver etiqueta-pericia.tsx).
 */

/** Menu que fecha com clique fora ou Esc. */
export function useMenu() {
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!aberto) return

    const aoClicar = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAberto(false)
    }
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAberto(false)
    }

    document.addEventListener("mousedown", aoClicar)
    document.addEventListener("keydown", aoTeclar)
    return () => {
      document.removeEventListener("mousedown", aoClicar)
      document.removeEventListener("keydown", aoTeclar)
    }
  }, [aberto])

  return { aberto, setAberto, ref }
}

export type Alinhamento = "esquerda" | "direita"

/** A caixa flutuante que sai do selo. No cartão o selo fica à esquerda; na lista, à direita. */
export function classesCaixa(alinhar: Alinhamento) {
  return cn(
    "animate-in fade-in slide-in-from-top-1 absolute z-30 mt-1.5 overflow-hidden rounded-xl bg-popover p-1.5 text-popover-foreground shadow-float duration-150 motion-reduce:animate-none",
    alinhar === "esquerda" ? "left-0" : "right-0"
  )
}

/**
 * Formulário curto: a data, salvar e voltar. Abre com a data que já
 * havia, ou vazio — sugerir "hoje" faria a pressa gravar uma data
 * errada com cara de certa.
 */
export function FormularioDataPericia({
  inicial,
  onSalvar,
  onVoltar,
  onTirar,
  rotuloVoltar = "Cancelar",
}: {
  inicial: string | null
  /** Devolve a mensagem de erro, ou null se gravou. */
  onSalvar: (data: string) => Promise<string | null>
  onVoltar: () => void
  /** Apagar a data que há. Só aparece quando há uma. */
  onTirar?: () => Promise<string | null>
  rotuloVoltar?: string
}) {
  const id = useId()
  const [valor, setValor] = useState(inicial ?? "")
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function executar(acao: () => Promise<string | null>) {
    setSalvando(true)
    setErro(null)
    const falha = await acao()
    setSalvando(false)
    if (falha) setErro(falha)
  }

  return (
    <form
      className="flex w-56 flex-col gap-2 p-1.5"
      onClick={(e) => e.stopPropagation()}
      onSubmit={(e) => {
        e.preventDefault()
        if (!valor) {
          setErro("Escolha a data da perícia.")
          return
        }
        executar(() => onSalvar(valor))
      }}
    >
      <label htmlFor={id} className="text-[13px] font-semibold">
        Data da perícia
      </label>
      <Input
        id={id}
        type="date"
        autoFocus
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? `${id}-erro` : undefined}
        className="tabular-nums"
      />
      {erro ? (
        <p id={`${id}-erro`} role="alert" className="text-xs leading-snug text-destructive">
          {erro}
        </p>
      ) : null}
      <div className="flex items-center gap-1.5">
        <Button type="submit" size="sm" disabled={salvando}>
          {salvando ? <Loader2 size={14} className="animate-spin" /> : null}
          Salvar
        </Button>
        <Button variant="ghost" size="sm" onClick={onVoltar} disabled={salvando}>
          {rotuloVoltar}
        </Button>
      </div>
      {onTirar && inicial ? (
        <button
          type="button"
          disabled={salvando}
          onClick={() => executar(onTirar)}
          className="self-start rounded-md text-xs font-medium text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          Tirar a data
        </button>
      ) : null}
    </form>
  )
}

/** Como a data aparece no selo: "hoje", ou dia/mês/ano curto. */
export function textoDataPericia(iso: string) {
  return iso === hojeIso() ? "hoje" : formatarDataCurta(iso)
}

/** Perícia que já passou: o selo apaga a cor para não competir com as próximas. */
export function periciaPassou(iso: string | null) {
  return Boolean(iso && iso < hojeIso())
}

/** O selo da data no BPC do deficiente. */
export function DataPericiaBpc({
  data,
  onGravar,
  alinhar = "esquerda",
}: {
  data: string | null
  onGravar: GravarPericia
  alinhar?: Alinhamento
}) {
  const { aberto, setAberto, ref } = useMenu()
  const passou = periciaPassou(data)

  async function salvar(nova: string | null) {
    const falha = await onGravar({ dataPericia: nova })
    if (!falha) setAberto(false)
    return falha
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setAberto((v) => !v)
        }}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-label={
          data
            ? `Perícia em ${formatarData(data)}. Trocar a data`
            : "Informar a data da perícia"
        }
        title={
          data
            ? `Perícia em ${formatarData(data)}${passou ? " — já passou" : ""}`
            : "O BPC tem perícia agendada depois do protocolo: informe a data"
        }
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs leading-none font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-1",
          data
            ? passou
              ? "bg-muted text-muted-foreground ring-1 ring-border ring-inset"
              : "bg-indigo-100 text-indigo-800 ring-1 ring-indigo-300 ring-inset dark:bg-indigo-950/60 dark:text-indigo-200 dark:ring-indigo-800"
            : "border border-dashed border-indigo-400 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-700 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
        )}
      >
        {data ? <CalendarDays size={13} strokeWidth={2} aria-hidden /> : <Plus size={13} strokeWidth={2.25} aria-hidden />}
        <span className="tabular-nums">{data ? `Perícia ${textoDataPericia(data)}` : "Data da perícia"}</span>
      </button>

      {aberto ? (
        <div role="dialog" aria-label="Data da perícia" className={classesCaixa(alinhar)}>
          <FormularioDataPericia
            inicial={data}
            onSalvar={(nova) => salvar(nova)}
            onVoltar={() => setAberto(false)}
            onTirar={() => salvar(null)}
          />
        </div>
      ) : null}
    </div>
  )
}
