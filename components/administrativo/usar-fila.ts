"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import type { ItemFila, PatchPericia } from "./tipos"

/** Fase encerrada não é fila de trabalho: some do quadro. */
const STATUS_ENCERRADOS = new Set(["CONCLUIDO", "ARQUIVADO"])

/**
 * Fila administrativa e as duas edições que ela permite. O quadro e a
 * página de cada família carregam a mesma coisa e mexem nos mesmos
 * campos — separar isso em dois lugares só criaria a chance de eles
 * discordarem.
 */
export function useFilaAdministrativa() {
  const [itens, setItens] = useState<ItemFila[]>([])
  const [carregando, setCarregando] = useState(true)

  const carregar = useCallback(() => {
    return fetch("/api/administrativo")
      .then((r) => (r.ok ? r.json() : { itens: [] }))
      .then((data) => setItens(data.itens ?? []))
      .catch((err) => console.error("Erro ao carregar a fila:", err))
      .finally(() => setCarregando(false))
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  const salvarFicha = useCallback(
    async (
      clienteId: string,
      patch: { observacoes?: string; senhaMeuInss?: string }
    ) => {
      const r = await fetch(`/api/clientes/${clienteId}/ficha`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      })

      if (!r.ok) throw new Error("Falha ao salvar a ficha")
      const dados = await r.json()

      // O mesmo cliente pode ocupar mais de uma família (BPC e revisão,
      // por exemplo). A ficha é uma só: atualiza em todas.
      setItens((atuais) =>
        atuais.map((item) =>
          item.cliente.id === clienteId
            ? {
                ...item,
                cliente: {
                  ...item.cliente,
                  observacoes: dados.observacoes ?? null,
                  senhaMeuInss: dados.senhaMeuInss ?? null,
                },
              }
            : item
        )
      )
    },
    []
  )

  /**
   * Etiqueta e/ou data da perícia de um item da fila.
   *
   * Item com processo: grava nele e troca só aquele item na tela.
   * Item que é só o cadastro do cliente: o servidor abre o requerimento
   * administrativo com a perícia (ver gravarPericiaDoCliente), e a fila
   * é relida — o item deixou de ser "sem requerimento", e o id dele
   * mudou junto.
   */
  const gravarPericia = useCallback(
    async (item: ItemFila, patch: PatchPericia): Promise<string | null> => {
      const url = item.processoId
        ? `/api/processos/${item.processoId}/pericia`
        : `/api/clientes/${item.cliente.id}/pericia`

      let r: Response
      try {
        r = await fetch(url, {
          method: item.processoId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        })
      } catch {
        return "Sem conexão. Tente de novo."
      }

      const dados = await r.json().catch(() => ({}))
      if (!r.ok) return (dados.error as string) || "Não foi possível salvar a perícia."

      if (!item.processoId) {
        await carregar()
        return null
      }

      setItens((atuais) =>
        atuais.map((i) =>
          i.processoId === item.processoId
            ? { ...i, situacaoPericia: dados.situacaoPericia ?? null, dataPericia: dados.dataPericia ?? null }
            : i
        )
      )
      return null
    },
    [carregar]
  )

  const ativos = useMemo(
    () => itens.filter((i) => !i.status || !STATUS_ENCERRADOS.has(i.status)),
    [itens]
  )

  return { ativos, carregando, salvarFicha, gravarPericia }
}
