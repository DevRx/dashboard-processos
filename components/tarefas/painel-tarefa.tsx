"use client"

import { useCallback, useEffect, useId, useState } from "react"
import {
  ArrowUpLeft,
  Check,
  CheckCircle2,
  CircleHelp,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Folder,
  Loader2,
  Lock,
  Pencil,
  Send,
  Trash2,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { DESTAQUE } from "@/components/ui/alerta"
import { formatarCPF, formatarData } from "@/lib/formatar"
import {
  RESULTADO_ANALISE_LABEL,
  analiseDaTarefa,
  dadosDoTexto,
  semAnalise,
  type AcaoHistorico,
  type Analise,
  type TeseDoCaso,
} from "@/lib/domain/tarefa"

/**
 * A tarefa aberta (redesenhada em 11/12/2026, pedido do Zeca).
 *
 * Em cima, a Tese do Caso: a parte pétrea — nome, nascimento, CPF,
 * senha do INSS, a tese e a análise (só o Claude escreve) e, por fim,
 * os relatos do cliente (o texto da tarefa, como vinha do TickTick):
 * o Zeca pôs os relatos aqui porque também não mudam (11/12/2026).
 * Aqui ninguém edita. Embaixo, duas abas:
 *
 *  - Sobre o caso: o link do Drive e os comentários da equipe. O
 *    comentário substitui a dúvida: é da própria tarefa, não abre
 *    subtarefa, e quem escreveu pode editar ou excluir.
 *  - Histórico: tudo o que mudou, quem mudou e quando, até a tarefa
 *    acabar — é a mesma conta do relatório de quem fez mais na semana.
 *
 * A tarefa que já é uma dúvida (das antigas) continua abrindo com o
 * "Responder", para quem precisa fechá-la.
 */

type Comentario = {
  id: string
  texto: string
  criadoEm: string
  editadoEm: string | null
  autor: { id: string; name: string } | null
}

type Painel = {
  eu: string
  tese: TeseDoCaso | null
  linkDrive: string | null
  linkDriveGravado: boolean
  comentarios: Comentario[]
  acoes: (AcaoHistorico & { autor: string; daDuvida?: string })[]
  duvidasAbertas: {
    id: string
    titulo: string
    criadoEm: string
    responsavel: { id: string; name: string } | null
  }[]
  tarefaPai: { id: string; titulo: string } | null
}

function quando(iso: string) {
  const d = new Date(iso)
  return `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  })}`
}

function idade(nascimento: string) {
  const [a, m, d] = nascimento.split("-").map(Number)
  const hoje = new Date()
  let anos = hoje.getFullYear() - a
  if (hoje.getMonth() + 1 < m || (hoje.getMonth() + 1 === m && hoje.getDate() < d)) anos--
  return anos
}

async function enviar(url: string, method: string, corpo?: unknown) {
  const r = await fetch(url, {
    method,
    headers: corpo ? { "Content-Type": "application/json" } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  })
  const json = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(json.error ?? "Não foi possível salvar. Tente de novo.")
  return json
}

function Aba({
  ativa,
  onClick,
  children,
  contagem,
  controla,
}: {
  ativa: boolean
  onClick: () => void
  children: React.ReactNode
  contagem?: number
  controla: string
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={ativa}
      aria-controls={controla}
      onClick={onClick}
      className={cn(
        "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        ativa
          ? "border-primary text-foreground"
          : "border-transparent text-muted-foreground hover:text-foreground"
      )}
    >
      {children}
      {contagem !== undefined && contagem > 0 ? (
        <span className="rounded-full bg-muted px-1.5 text-xs font-bold tabular-nums">
          {contagem}
        </span>
      ) : null}
    </button>
  )
}

// ── Tese do Caso ──────────────────────────────────────────

const CLASSE_ICONE =
  "flex size-7 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"

/**
 * Copia um dado da Tese para colar no Meu INSS e nos protocolos
 * administrativos. Confirma com o ícone de visto e um aviso curto, lido
 * também pelo leitor de tela. Se o navegador recusar a cópia, `onFalha`
 * decide o que fazer: a senha, por exemplo, aparece para ser copiada à mão.
 */
function BotaoCopiar({
  valor,
  rotulo,
  aviso,
  onFalha,
}: {
  valor: string
  rotulo: string
  aviso: string
  onFalha?: () => void
}) {
  const [copiado, setCopiado] = useState(false)

  async function copiar() {
    try {
      await navigator.clipboard.writeText(valor)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    } catch {
      onFalha?.()
    }
  }

  return (
    <>
      <button type="button" onClick={copiar} aria-label={rotulo} title={rotulo} className={CLASSE_ICONE}>
        {copiado ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
      </button>
      <span aria-live="polite" className="text-xs text-emerald-700 dark:text-emerald-400">
        {copiado ? aviso : ""}
      </span>
    </>
  )
}

/** CPF à vista; o copiar leva só os números, como o Meu INSS pede. */
function Cpf({ cpf }: { cpf: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className="tabular-nums">{formatarCPF(cpf)}</span>
      <BotaoCopiar valor={cpf.replace(/\D/g, "")} rotulo="Copiar o CPF (só os números)" aviso="Copiado" />
    </span>
  )
}

function Senha({ senha }: { senha: string }) {
  const [visivel, setVisivel] = useState(false)

  return (
    <span className="flex items-center gap-1">
      <span className="font-medium tabular-nums">{visivel ? senha : "••••••••"}</span>
      <button
        type="button"
        onClick={() => setVisivel((v) => !v)}
        aria-label={visivel ? "Esconder a senha" : "Mostrar a senha"}
        title={visivel ? "Esconder" : "Mostrar"}
        className={CLASSE_ICONE}
      >
        {visivel ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>
      <BotaoCopiar valor={senha} rotulo="Copiar a senha" aviso="Copiada" onFalha={() => setVisivel(true)} />
    </span>
  )
}

function Dado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd className="mt-0.5 min-h-7 text-[13px] leading-7 break-words">{children}</dd>
    </div>
  )
}

function TeseDoCasoBloco({
  tese,
  cpf,
  senhaInss,
  analise,
  relatos,
  carregando,
}: {
  tese: TeseDoCaso | null
  /** Da Tese ou, enquanto ela não tem, do texto da tarefa. */
  cpf: string | null
  senhaInss: string | null
  analise: Analise | null
  relatos: string
  carregando: boolean
}) {
  const falta = <span className="text-muted-foreground">—</span>
  const vazia = !tese && !analise

  return (
    <section
      aria-labelledby="tese-do-caso"
      className="rounded-lg border-l-[3px] border-foreground/70 bg-muted/40 px-3.5 py-3 ring-1 ring-foreground/[0.06]"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="tese-do-caso" className="flex items-center gap-1.5 text-sm font-bold">
          <Lock size={13} aria-hidden className="shrink-0 text-muted-foreground" />
          Tese do Caso
        </h3>
        <p className="text-xs text-muted-foreground">Dados e tese: só o Claude escreve</p>
      </div>

      {carregando && vazia ? (
        <p className="py-3 text-center text-muted-foreground">
          <Loader2 size={14} className="mx-auto animate-spin" aria-label="Carregando" />
        </p>
      ) : (
        <>
          <dl className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
            <Dado rotulo="Nome">{tese?.nome ?? falta}</Dado>
            <Dado rotulo="Data de nascimento">
              {tese?.dataNascimento ? (
                <>
                  {formatarData(tese.dataNascimento)}
                  <span className="text-muted-foreground"> ({idade(tese.dataNascimento)} anos)</span>
                </>
              ) : (
                falta
              )}
            </Dado>
            <Dado rotulo="CPF">{cpf ? <Cpf cpf={cpf} /> : falta}</Dado>
            <Dado rotulo="Senha do INSS">{senhaInss ? <Senha senha={senhaInss} /> : falta}</Dado>
          </dl>

          {vazia ? (
            <p className="mt-2 text-xs text-muted-foreground">
              O Claude ainda não escreveu a tese deste caso. Ele preenche quando analisa os documentos no Drive.
              {cpf || senhaInss ? " CPF e senha vieram do texto da tarefa." : null}
            </p>
          ) : null}

          {tese?.tese ? (
            <div className="mt-3 border-t border-foreground/[0.08] pt-2.5">
              <p className="text-xs text-muted-foreground">A tese</p>
              <p className="mt-1 text-[13px] leading-relaxed whitespace-pre-wrap">{tese.tese}</p>
            </div>
          ) : null}

          {analise ? (
            <div className="mt-3 border-t border-foreground/[0.08] pt-2.5">
              <p className="text-xs text-muted-foreground">
                Análise de {formatarData(analise.data)}:{" "}
                <span className="font-semibold text-foreground">caso {RESULTADO_ANALISE_LABEL[analise.resultado]}</span>
              </p>
              <p className="mt-1 text-[13px] leading-relaxed whitespace-pre-wrap">{analise.parecer}</p>
            </div>
          ) : null}

        </>
      )}

      {/* Os relatos vêm do texto da tarefa, não da busca: aparecem já,
          mesmo enquanto o resto carrega. */}
      <div className="mt-3 border-t border-foreground/[0.08] pt-2.5">
        <p id="relatos-do-cliente" className="text-xs text-muted-foreground">
          Relatos do cliente
        </p>
        {relatos ? (
          <div
            tabIndex={0}
            aria-labelledby="relatos-do-cliente"
            className="mt-1 max-h-64 overflow-y-auto rounded-sm text-[13px] leading-relaxed break-words whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {relatos}
          </div>
        ) : (
          <p className="mt-1 text-[13px] text-muted-foreground">Nada escrito na tarefa.</p>
        )}
      </div>
    </section>
  )
}

// ── Sobre o caso ──────────────────────────────────────────

function LinkDoDrive({
  link,
  gravado,
  onSalvar,
}: {
  link: string | null
  gravado: boolean
  onSalvar: (link: string) => Promise<void>
}) {
  const [editando, setEditando] = useState(false)
  const [valor, setValor] = useState(link ?? "")
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const campo = useId()

  async function salvar() {
    setSalvando(true)
    setErro(null)
    try {
      await onSalvar(valor.trim())
      setEditando(false)
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar o link.")
    } finally {
      setSalvando(false)
    }
  }

  if (!editando && link) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-muted px-3 text-[13px] font-semibold outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <Folder size={14} aria-hidden />
          Abrir a pasta no Drive
          <ExternalLink size={12} aria-hidden className="text-muted-foreground" />
        </a>
        <button
          type="button"
          onClick={() => setEditando(true)}
          className="h-8 rounded-lg px-2 text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          Trocar o link
        </button>
        {!gravado ? (
          <span className="text-xs text-muted-foreground">achado no texto da tarefa</span>
        ) : null}
      </div>
    )
  }

  return (
    <div>
      <label htmlFor={campo} className="text-xs text-muted-foreground">
        Link da pasta do cliente no Drive
      </label>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <input
          id={campo}
          type="url"
          inputMode="url"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder="https://drive.google.com/…"
          className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        />
        <Button size="sm" onClick={salvar} disabled={salvando || (!valor.trim() && !link)}>
          {salvando ? <Loader2 size={13} className="animate-spin" /> : null}
          Salvar link
        </Button>
        {link ? (
          <Button size="sm" variant="ghost" onClick={() => setEditando(false)}>
            Cancelar
          </Button>
        ) : null}
      </div>
      {erro ? <p className="mt-1 text-xs text-destructive">{erro}</p> : null}
    </div>
  )
}

function UmComentario({
  c,
  meu,
  onEditar,
  onExcluir,
}: {
  c: Comentario
  meu: boolean
  onEditar: (texto: string) => Promise<void>
  onExcluir: () => Promise<void>
}) {
  const [modo, setModo] = useState<"ver" | "editar" | "excluir">("ver")
  const [texto, setTexto] = useState(c.texto)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function rodar(fn: () => Promise<void>) {
    setOcupado(true)
    setErro(null)
    try {
      await fn()
      setModo("ver")
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.")
    } finally {
      setOcupado(false)
    }
  }

  return (
    <li className="rounded-lg bg-card px-3 py-2 ring-1 ring-foreground/[0.08]">
      <div className="flex items-baseline gap-2">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{c.autor?.name ?? "Alguém que saiu do escritório"}</span>{" "}
          <span className="tabular-nums">{quando(c.criadoEm)}</span>
          {c.editadoEm ? <span title={`Editado em ${quando(c.editadoEm)}`}> (editado)</span> : null}
        </p>
        {meu && modo === "ver" ? (
          <span className="flex shrink-0 gap-0.5">
            <button
              type="button"
              onClick={() => setModo("editar")}
              aria-label="Editar o comentário"
              title="Editar"
              className="flex size-7 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <Pencil size={13} />
            </button>
            <button
              type="button"
              onClick={() => setModo("excluir")}
              aria-label="Excluir o comentário"
              title="Excluir"
              className="flex size-7 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <Trash2 size={13} />
            </button>
          </span>
        ) : null}
      </div>

      {modo === "editar" ? (
        <div className="mt-1.5">
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={3}
            autoFocus
            aria-label="Texto do comentário"
            className="w-full resize-y rounded-lg border border-input bg-card px-3 py-2 text-[13px] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          />
          <div className="mt-1.5 flex items-center gap-2">
            <Button size="sm" onClick={() => rodar(() => onEditar(texto))} disabled={ocupado || !texto.trim()}>
              {ocupado ? <Loader2 size={13} className="animate-spin" /> : null}
              Salvar
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setTexto(c.texto)
                setModo("ver")
              }}
            >
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-1 text-[13px] leading-relaxed whitespace-pre-wrap">{c.texto}</p>
      )}

      {modo === "excluir" ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-destructive/[0.06] px-2.5 py-2" role="alert">
          <span className="flex-1 text-xs">Excluir este comentário? O histórico vai guardar que ele existiu.</span>
          <Button size="sm" variant="destructive" onClick={() => rodar(onExcluir)} disabled={ocupado}>
            {ocupado ? <Loader2 size={13} className="animate-spin" /> : null}
            Excluir
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setModo("ver")}>
            Cancelar
          </Button>
        </div>
      ) : null}

      {erro ? <p className="mt-1 text-xs text-destructive">{erro}</p> : null}
    </li>
  )
}

function NovoComentario({ onComentar }: { onComentar: (texto: string) => Promise<void> }) {
  const [texto, setTexto] = useState("")
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const campo = useId()

  async function comentar() {
    if (!texto.trim() || enviando) return
    setEnviando(true)
    setErro(null)
    try {
      await onComentar(texto)
      setTexto("")
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível comentar.")
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div>
      <label htmlFor={campo} className="text-xs text-muted-foreground">
        Novo comentário
      </label>
      <textarea
        id={campo}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) comentar()
        }}
        rows={2}
        placeholder="O que o cliente contou, o que foi combinado, o que falta…"
        className="mt-1 w-full resize-y rounded-lg border border-input bg-card px-3 py-2 text-[13px] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      />
      <div className="mt-1.5 flex items-center gap-3">
        <Button size="sm" onClick={comentar} disabled={!texto.trim() || enviando}>
          {enviando ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
          Comentar
        </Button>
        {erro ? <span className="text-xs text-destructive">{erro}</span> : null}
      </div>
    </div>
  )
}

// ── Histórico ─────────────────────────────────────────────

function LinhaDoTempo({ acoes }: { acoes: Painel["acoes"] }) {
  if (acoes.length === 0) {
    return <p className="py-8 text-center text-[13px] text-muted-foreground">Nada aconteceu com esta tarefa ainda.</p>
  }

  return (
    <ol className="flex flex-col">
      {acoes.map((a, i) => (
        <li key={a.chave} className="relative flex gap-3 pb-3.5">
          {/* O fio da linha do tempo liga um ponto ao próximo. */}
          {i < acoes.length - 1 ? (
            <span aria-hidden className="absolute top-4 bottom-0 left-[5px] w-px bg-foreground/10" />
          ) : null}
          <span
            aria-hidden
            className={cn(
              "mt-1.5 size-[11px] shrink-0 rounded-full ring-2 ring-background",
              a.concluiu ? "bg-emerald-600" : a.autorId ? "bg-foreground/60" : "bg-foreground/25"
            )}
          />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] leading-snug">
              <span className="font-semibold">{a.autor}</span>{" "}
              <span className="text-muted-foreground">{a.frases.join("; ")}</span>
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {quando(a.em)}
              {a.daDuvida ? <> · na dúvida “{a.daDuvida}”</> : null}
            </p>
            {a.textos.map((t, j) => (
              <p key={j} className="mt-1 rounded-lg bg-muted/60 px-2.5 py-1.5 text-[13px] leading-relaxed whitespace-pre-wrap">
                {t}
              </p>
            ))}
            {a.concluiu ? (
              <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 size={12} aria-hidden />
                Tarefa concluída
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  )
}

/** Responder uma dúvida antiga fecha a dúvida — por isso o aviso antes do botão. */
function Responder({ onResponder }: { onResponder: (resposta: string) => Promise<void> }) {
  const [resposta, setResposta] = useState("")
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function responder() {
    setEnviando(true)
    setErro(null)
    try {
      await onResponder(resposta)
      setResposta("")
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível responder")
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="rounded-lg bg-muted/50 p-3">
      <label className="text-xs text-muted-foreground" htmlFor="resposta-duvida">
        Resposta
      </label>
      <textarea
        id="resposta-duvida"
        value={resposta}
        onChange={(e) => setResposta(e.target.value)}
        rows={3}
        autoFocus
        placeholder="A resposta fica junto da pergunta, para quem reabrir o caso depois."
        className="mt-1 w-full resize-y rounded-lg border border-input bg-card px-3 py-2 text-[13px] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={responder} disabled={!resposta.trim() || enviando}>
          {enviando ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
          Responder e concluir
        </Button>
        <span className="text-xs text-muted-foreground">Responder conclui a dúvida e tira o cartão do quadro.</span>
        {erro ? <span className="text-xs text-destructive">{erro}</span> : null}
      </div>
    </div>
  )
}

// ── O conteúdo, montado por tarefa ────────────────────────

/**
 * Fica separado e com `key={tarefaId}` de propósito: abrir outra
 * tarefa remonta em vez de reaproveitar o estado da anterior (zerar
 * dentro de um efeito seria setState síncrono em efeito).
 */
function ConteudoPainel({
  tarefaId,
  descricao,
  ehDuvida,
  onMudou,
}: {
  tarefaId: string
  descricao: string | null
  ehDuvida: boolean
  onMudou: () => void
}) {
  const [aba, setAba] = useState<"caso" | "historico">("caso")
  const [dados, setDados] = useState<Painel | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [falhou, setFalhou] = useState(false)
  const idCaso = useId()
  const idHistorico = useId()

  // Todo setState mora nos callbacks da promessa: o efeito só dispara
  // a busca, e a regra do projeto barra setState síncrono em efeito.
  const carregar = useCallback(
    () =>
      fetch(`/api/tarefas/${tarefaId}/painel`, { cache: "no-store" })
        .then(async (r) => {
          if (!r.ok) throw new Error(String(r.status))
          setDados(await r.json())
          setFalhou(false)
        })
        .catch(() => setFalhou(true))
        .finally(() => setCarregando(false)),
    [tarefaId]
  )

  useEffect(() => {
    carregar()
  }, [carregar])

  const analise = analiseDaTarefa(descricao)
  const tese = dados?.tese ?? null
  // CPF e senha escritos no texto sobem para a Tese e saem dos relatos;
  // o que o Claude gravou na Tese vale primeiro.
  const doTexto = dadosDoTexto(semAnalise(descricao), tese)
  const base = `/api/tarefas/${tarefaId}`

  async function depois(fn: () => Promise<unknown>) {
    await fn()
    await carregar()
    onMudou()
  }

  const respondida = dados?.acoes.some((a) => !a.daDuvida && a.frases.includes("respondeu"))

  return (
    <>
      {dados?.tarefaPai ? (
        <DialogDescription className="flex items-center gap-1">
          <ArrowUpLeft size={13} className="shrink-0" />
          saiu de: {dados.tarefaPai.titulo}
        </DialogDescription>
      ) : null}

      <TeseDoCasoBloco
        tese={tese}
        cpf={tese?.cpf ?? doTexto.cpf}
        senhaInss={tese?.senhaInss ?? doTexto.senhaInss}
        analise={analise}
        relatos={doTexto.relatos}
        carregando={carregando}
      />

      <div role="tablist" aria-label="Partes da tarefa" className="flex border-b border-border">
        <Aba ativa={aba === "caso"} onClick={() => setAba("caso")} controla={idCaso} contagem={dados?.comentarios.length}>
          {ehDuvida ? "A dúvida" : "Sobre o caso"}
        </Aba>
        <Aba ativa={aba === "historico"} onClick={() => setAba("historico")} controla={idHistorico} contagem={dados?.acoes.length}>
          Histórico
        </Aba>
      </div>

      {falhou && !dados ? (
        <p className="py-6 text-center text-[13px] text-destructive">
          Não foi possível abrir os comentários e o histórico.{" "}
          <button type="button" onClick={carregar} className="underline underline-offset-2">
            Tentar de novo
          </button>
        </p>
      ) : carregando && !dados ? (
        <p className="py-8 text-center text-muted-foreground">
          <Loader2 size={15} className="mx-auto animate-spin" aria-label="Carregando" />
        </p>
      ) : aba === "historico" ? (
        <div id={idHistorico} role="tabpanel">
          <LinhaDoTempo acoes={dados?.acoes ?? []} />
        </div>
      ) : (
        <div id={idCaso} role="tabpanel" className="flex flex-col gap-4">
          {ehDuvida ? (
            respondida ? (
              <p className="rounded-lg bg-emerald-50 px-3 py-2.5 text-[13px] text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900">
                Respondida. A resposta está no histórico.
              </p>
            ) : (
              <Responder
                onResponder={(resposta) => depois(() => enviar(`${base}/resposta`, "POST", { resposta }))}
              />
            )
          ) : null}

          <LinkDoDrive
            key={dados?.linkDrive ?? "sem-link"}
            link={dados?.linkDrive ?? null}
            gravado={dados?.linkDriveGravado ?? false}
            onSalvar={(linkDrive) => depois(() => enviar(base, "PATCH", { linkDrive }))}
          />

          {dados && dados.duvidasAbertas.length > 0 ? (
            <section aria-labelledby={`${idCaso}-duvidas`}>
              <h3 id={`${idCaso}-duvidas`} className="text-sm font-semibold">
                Dúvidas antigas esperando resposta
              </h3>
              <ul className="mt-1.5 flex flex-col gap-1.5">
                {dados.duvidasAbertas.map((d) => (
                  <li key={d.id} className={cn("rounded-lg px-3 py-2 text-[13px] leading-snug ring-1", DESTAQUE.duvidaCaixa)}>
                    <p className="flex items-start gap-1.5 font-medium">
                      <CircleHelp size={13} aria-hidden className={cn("mt-0.5 shrink-0", DESTAQUE.duvidaIcone)} />
                      {d.titulo}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      com {d.responsavel?.name ?? "ninguém"}, desde {quando(d.criadoEm)}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby={`${idCaso}-equipe`}>
            <h3 id={`${idCaso}-equipe`} className="text-sm font-semibold">
              Anotações da equipe
            </h3>
            {dados && dados.comentarios.length > 0 ? (
              <ul className="mt-1.5 flex flex-col gap-1.5">
                {dados.comentarios.map((c) => (
                  <UmComentario
                    key={`${c.id}-${c.editadoEm ?? ""}`}
                    c={c}
                    meu={c.autor?.id === dados.eu}
                    onEditar={(texto) => depois(() => enviar(`${base}/comentarios/${c.id}`, "PATCH", { texto }))}
                    onExcluir={() => depois(() => enviar(`${base}/comentarios/${c.id}`, "DELETE"))}
                  />
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">Ninguém comentou ainda.</p>
            )}
            <div className="mt-3">
              <NovoComentario onComentar={(texto) => depois(() => enviar(`${base}/comentarios`, "POST", { texto }))} />
            </div>
          </section>
        </div>
      )}
    </>
  )
}

export function PainelTarefa({
  tarefaId,
  titulo,
  descricao,
  pasta,
  ehDuvida,
  aberto,
  onFechar,
  onMudou,
}: {
  tarefaId: string | null
  titulo: string
  /** O texto da tarefa — no TickTick era aqui que morava o caso inteiro. */
  descricao?: string | null
  pasta?: string | null
  ehDuvida: boolean
  aberto: boolean
  onFechar: () => void
  /** O quadro precisa saber que algo mudou. */
  onMudou: () => void
}) {
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {ehDuvida ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold",
                  DESTAQUE.duvidaEtiqueta
                )}
              >
                <CircleHelp size={11} aria-hidden />
                dúvida
              </span>
            ) : null}
            <span className="min-w-0">{titulo}</span>
          </DialogTitle>
          {pasta ? (
            <DialogDescription className="flex items-center gap-1">
              <Folder size={13} className="shrink-0" aria-hidden />
              {pasta}
            </DialogDescription>
          ) : null}
        </DialogHeader>

        {aberto && tarefaId ? (
          <ConteudoPainel key={tarefaId} tarefaId={tarefaId} descricao={descricao ?? null} ehDuvida={ehDuvida} onMudou={onMudou} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
