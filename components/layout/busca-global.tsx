"use client"

import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import { useEffect, useId, useRef, useState } from "react"
import { Loader2, Search, X } from "lucide-react"

import { Avatar } from "@/components/ui/avatar"
import { CORES_TIME } from "@/components/tarefas/cores-time"
import { formatarCPF } from "@/lib/formatar"
import { cn } from "@/lib/utils"
import type { ClienteAchado, TarefaAchada } from "@/app/api/busca/route"

// O painel só carrega quando alguém abre uma tarefa pela busca.
const PainelTarefa = dynamic(() => import("@/components/tarefas/painel-tarefa").then((m) => m.PainelTarefa), {
  ssr: false,
})

type Resultado = { clientes: ClienteAchado[]; tarefas: TarefaAchada[] }
type Item = { tipo: "cliente"; c: ClienteAchado } | { tipo: "tarefa"; t: TarefaAchada }

const ESPERA_MS = 200

/**
 * A busca de cliente do topo de todas as telas (11/12/2026): nome,
 * número (telefone, processo, NB) ou CPF. ⌘K ou "/" leva até ela, as
 * setas andam pela lista e Enter abre. Cliente abre a ficha; tarefa
 * abre o painel ali mesmo, com a Tese do Caso, o CPF e a senha para
 * copiar.
 */
export function BuscaGlobal() {
  const router = useRouter()
  const idLista = useId()
  const campo = useRef<HTMLInputElement>(null)
  const caixa = useRef<HTMLDivElement>(null)

  const [texto, setTexto] = useState("")
  const [aberta, setAberta] = useState(false)
  // No celular o campo fica atrás de um botão e cobre o topo ao abrir.
  const [expandida, setExpandida] = useState(false)
  // A resposta guarda a pergunta que a gerou: enquanto a do texto atual
  // não chega, a lista anterior fica à vista (sem piscar) e o giro avisa.
  const [resposta, setResposta] = useState<{ q: string; dados: Resultado | null; falhou: boolean } | null>(null)
  const [ativo, setAtivo] = useState(0)
  const [tarefa, setTarefa] = useState<TarefaAchada | null>(null)

  const consulta = texto.trim()
  const valendo = consulta.length >= 2
  const resultado = valendo ? (resposta?.dados ?? null) : null
  const falhou = valendo && resposta?.q === consulta && resposta.falhou
  const buscando = valendo && resposta?.q !== consulta
  const itens: Item[] = resultado
    ? [
        ...resultado.clientes.map((c) => ({ tipo: "cliente" as const, c })),
        ...resultado.tarefas.map((t) => ({ tipo: "tarefa" as const, t })),
      ]
    : []

  // Busca enquanto digita, com uma pausa curta e só a última valendo.
  useEffect(() => {
    if (consulta.length < 2) return
    const controle = new AbortController()
    const relogio = setTimeout(() => {
      fetch(`/api/busca?q=${encodeURIComponent(consulta)}`, { signal: controle.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((dados: Resultado) => {
          setResposta({ q: consulta, dados, falhou: false })
          setAtivo(0)
        })
        .catch(() => {
          if (!controle.signal.aborted) setResposta((r) => ({ q: consulta, dados: r?.dados ?? null, falhou: true }))
        })
    }, ESPERA_MS)
    return () => {
      clearTimeout(relogio)
      controle.abort()
    }
  }, [consulta])

  // ⌘K / Ctrl+K em qualquer lugar; "/" quando não se está digitando.
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      const digitando = alvo.closest("input, textarea, select, [contenteditable=true]")
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !digitando)) {
        e.preventDefault()
        setExpandida(true)
        setAberta(true)
        requestAnimationFrame(() => campo.current?.focus())
      }
    }
    document.addEventListener("keydown", aoTeclar)
    return () => document.removeEventListener("keydown", aoTeclar)
  }, [])

  // Clicar fora fecha a lista.
  useEffect(() => {
    if (!aberta) return
    const aoClicar = (e: MouseEvent) => {
      if (!caixa.current?.contains(e.target as Node)) {
        setAberta(false)
        setExpandida(false)
      }
    }
    document.addEventListener("mousedown", aoClicar)
    return () => document.removeEventListener("mousedown", aoClicar)
  }, [aberta])

  function fechar() {
    setAberta(false)
    setExpandida(false)
    campo.current?.blur()
  }

  function escolher(item: Item) {
    fechar()
    if (item.tipo === "cliente") {
      setTexto("")
      router.push(`/clientes/${item.c.id}`)
    } else {
      setTarefa(item.t)
    }
  }

  function aoTeclarNoCampo(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      e.preventDefault()
      if (texto) setTexto("")
      else fechar()
    } else if (e.key === "ArrowDown" && itens.length) {
      e.preventDefault()
      setAberta(true)
      setAtivo((i) => (i + 1) % itens.length)
    } else if (e.key === "ArrowUp" && itens.length) {
      e.preventDefault()
      setAtivo((i) => (i - 1 + itens.length) % itens.length)
    } else if (e.key === "Enter" && itens[ativo]) {
      e.preventDefault()
      escolher(itens[ativo])
    }
  }

  const mostrarLista = aberta && consulta.length >= 2
  const idItem = (i: number) => `${idLista}-${i}`

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setExpandida(true)
          setAberta(true)
          requestAnimationFrame(() => campo.current?.focus())
        }}
        aria-label="Buscar cliente"
        className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring/60 sm:hidden"
      >
        <Search size={18} strokeWidth={1.75} />
      </button>

      <div
        ref={caixa}
        className={cn(
          "sm:relative sm:inset-auto sm:z-auto sm:block sm:w-64 sm:bg-transparent sm:px-0 lg:w-80",
          expandida ? "absolute inset-0 z-40 flex items-center gap-2 bg-background px-3" : "hidden"
        )}
      >
        <div className="relative min-w-0 flex-1">
          <Search
            size={15}
            strokeWidth={1.9}
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
          />
          <input
            ref={campo}
            type="search"
            role="combobox"
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value)
              setAberta(true)
            }}
            onFocus={() => setAberta(true)}
            onKeyDown={aoTeclarNoCampo}
            placeholder="Buscar cliente: nome, número ou CPF"
            aria-label="Buscar cliente por nome, número ou CPF"
            aria-expanded={mostrarLista}
            aria-controls={idLista}
            aria-autocomplete="list"
            aria-activedescendant={mostrarLista && itens[ativo] ? idItem(ativo) : undefined}
            autoComplete="off"
            spellCheck={false}
            className="h-9 w-full rounded-[10px] bg-foreground/[0.06] pr-14 pl-8 text-[13px] outline-none placeholder:text-muted-foreground focus:bg-card focus:ring-2 focus:ring-ring/40 [&::-webkit-search-cancel-button]:hidden"
          />
          <span className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
            {buscando ? <Loader2 size={14} className="animate-spin text-muted-foreground" aria-label="Buscando" /> : null}
            {texto ? (
              <button
                type="button"
                onClick={() => {
                  setTexto("")
                  campo.current?.focus()
                }}
                aria-label="Limpar busca"
                className="flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
              >
                <X size={13} />
              </button>
            ) : (
              <kbd className="hidden rounded-[5px] bg-foreground/[0.07] px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground lg:inline">
                ⌘K
              </kbd>
            )}
          </span>

          {mostrarLista ? (
            <div className="absolute top-full right-0 left-0 z-50 mt-1.5 sm:left-auto sm:w-[28rem]">
              <ListaDeResultados
                idLista={idLista}
                idItem={idItem}
                itens={itens}
                resultado={resultado}
                ativo={ativo}
                buscando={buscando}
                falhou={falhou}
                consulta={consulta}
                onEscolher={escolher}
                onApontar={setAtivo}
              />
            </div>
          ) : null}
        </div>

        {expandida ? (
          <button type="button" onClick={fechar} className="shrink-0 px-1 text-[13px] font-medium text-foreground sm:hidden">
            Cancelar
          </button>
        ) : null}
      </div>

      <PainelTarefa
        tarefaId={tarefa?.id ?? null}
        titulo={tarefa?.titulo ?? ""}
        descricao={tarefa?.descricao ?? null}
        pasta={tarefa?.lugar ?? null}
        ehDuvida={tarefa?.tipo === "DUVIDA"}
        aberto={Boolean(tarefa)}
        onFechar={() => setTarefa(null)}
        onMudou={() => router.refresh()}
      />
    </>
  )
}

function ListaDeResultados({
  idLista,
  idItem,
  itens,
  resultado,
  ativo,
  buscando,
  falhou,
  consulta,
  onEscolher,
  onApontar,
}: {
  idLista: string
  idItem: (i: number) => string
  itens: Item[]
  resultado: Resultado | null
  ativo: number
  buscando: boolean
  falhou: boolean
  consulta: string
  onEscolher: (item: Item) => void
  onApontar: (i: number) => void
}) {
  const nClientes = resultado?.clientes.length ?? 0

  const linha = (item: Item, i: number) => (
    <li
      key={item.tipo === "cliente" ? `c-${item.c.id}` : `t-${item.t.id}`}
      id={idItem(i)}
      role="option"
      aria-selected={i === ativo}
      // mousedown, não click: o campo não perde o foco antes da escolha.
      onMouseDown={(e) => {
        e.preventDefault()
        onEscolher(item)
      }}
      onMouseMove={() => onApontar(i)}
      className={cn(
        "flex cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2",
        i === ativo ? "bg-accent text-accent-foreground" : ""
      )}
    >
      {item.tipo === "cliente" ? <LinhaCliente c={item.c} /> : <LinhaTarefa t={item.t} />}
    </li>
  )

  let corpo: React.ReactNode
  if (falhou) {
    corpo = <p className="px-3 py-3 text-[13px] text-muted-foreground">A busca não respondeu. Tente de novo em instantes.</p>
  } else if (!resultado) {
    corpo = <p className="px-3 py-3 text-[13px] text-muted-foreground">Buscando…</p>
  } else if (itens.length === 0) {
    corpo = (
      <p className="px-3 py-3 text-[13px] text-muted-foreground">
        {buscando ? "Buscando…" : `Nada com “${consulta}”. Tente o nome, o CPF ou o final do telefone.`}
      </p>
    )
  } else {
    corpo = (
      <ul id={idLista} role="listbox" aria-label="Resultados da busca" className="flex flex-col">
        {nClientes > 0 ? (
          <li role="presentation" className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">
            Clientes
          </li>
        ) : null}
        {itens.slice(0, nClientes).map((item, i) => linha(item, i))}
        {itens.length > nClientes ? (
          <li role="presentation" className="px-2.5 pt-2.5 pb-1 text-xs font-medium text-muted-foreground">
            Tarefas
          </li>
        ) : null}
        {itens.slice(nClientes).map((item, i) => linha(item, nClientes + i))}
      </ul>
    )
  }

  return (
    <div className="max-h-[70vh] overflow-y-auto rounded-2xl bg-popover p-1.5 text-popover-foreground shadow-float">
      {corpo}
    </div>
  )
}

function LinhaCliente({ c }: { c: ClienteAchado }) {
  const detalhes = [c.cpf ? `CPF ${formatarCPF(c.cpf)}` : null, c.telefone].filter(Boolean).join(" · ")
  return (
    <>
      <Avatar nome={c.nome} tamanho="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">{c.nome}</span>
        {detalhes ? <span className="block truncate text-xs text-muted-foreground tabular-nums">{detalhes}</span> : null}
      </span>
    </>
  )
}

function LinhaTarefa({ t }: { t: TarefaAchada }) {
  return (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center" aria-hidden>
        <span className={cn("size-2.5 rounded-full", t.setor ? CORES_TIME[t.setor].ponto : "bg-muted-foreground/40")} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[13px] font-medium", !t.aberta && "text-muted-foreground")}>{t.titulo}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {t.lugar}
          {t.trecho ? ` · ${t.trecho}` : ""}
        </span>
      </span>
    </>
  )
}
