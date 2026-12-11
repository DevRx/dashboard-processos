// ─────────────────────────────────────────────────────────
// Domínio: como o escritório identifica um cliente
//
// Não é por CPF. No dia a dia — e em todo título de tarefa vindo do
// TickTick — o cliente é **nome (um ou dois) + os 4 últimos dígitos do
// celular**:
//
//   "VANI 7791 — PRORROGAÇÃO DO AUXÍLIO-DOENÇA NEGADA"
//   "ANTONIO EDUARDO FERREIRA - 2342"
//
// Os 4 dígitos existem porque nome repete: dois "José Carlos" no
// escritório se separam pelo fim do telefone, que a equipe sabe de
// cabeça. É uma convenção humana, e é ela que precisa funcionar aqui
// — não a chave que seria mais bonita no banco.
//
// Usado para ligar uma tarefa ao cliente dela sem ninguém digitar
// nada: ao concluir o protocolo judicial, é por aqui que o sistema
// descobre de quem é o processo que vai nascer.
// ─────────────────────────────────────────────────────────

export type Identificacao = {
  /** Nome como estava escrito, para mostrar a quem confere. */
  nome: string
  /** Os 4 últimos dígitos do celular. */
  fim: string
}

/**
 * Sinais de que os 4 dígitos NÃO são telefone. Sem isto, "AÇÃO 2026"
 * viraria o cliente "AÇÃO" de telefone 2026 — e o ano é o engano mais
 * provável, porque está em muito título.
 */
function pareceAno(quatro: string): boolean {
  const n = Number(quatro)
  return n >= 1900 && n <= 2100
}

/**
 * Tira a identificação do título de uma tarefa.
 *
 * Devolve `null` quando não dá para afirmar — e isso é melhor que
 * adivinhar: um palpite errado liga o processo ao cliente errado, e
 * daí sai petição no nome de quem não é.
 */
export function identificacaoDoTitulo(titulo: string): Identificacao | null {
  const limpo = titulo.trim()
  if (!limpo) return null

  // Nome, um separador opcional (-, –, —) e quatro dígitos. O nome é
  // ganancioso ao contrário (`+?`) para parar no primeiro número.
  const m = /^([^\d]{2,}?)\s*[-–—]?\s*(\d{4})(?!\d)/.exec(limpo)
  if (!m) return null

  const nome = m[1].replace(/[\s\-–—·|]+$/, "").trim()
  const fim = m[2]
  if (!nome || pareceAno(fim)) return null

  return { nome, fim }
}

/** Só os dígitos, para comparar telefone escrito de qualquer jeito. */
export function digitos(valor: string | null | undefined): string {
  return (valor ?? "").replace(/\D/g, "")
}

/**
 * Compara ignorando acento e caixa: a equipe escreve "VANI", "Vani" e
 * "vani" para a mesma pessoa.
 */
export function achatar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
}

/**
 * O cliente corresponde à identificação?
 *
 * Exige as duas coisas: o fim do telefone **e** o nome. O telefone
 * sozinho erraria quando dois clientes tivessem o mesmo final; o nome
 * sozinho erraria em homônimo — que é exatamente o que os 4 dígitos
 * existem para resolver.
 *
 * O nome confere quando o primeiro nome do cliente abre o nome do
 * título, ou o contrário: a equipe escreve "ANTONIO EDUARDO FERREIRA"
 * numa tarefa e "ANTONIO" na outra, e as duas são a mesma pessoa.
 */
export function clienteCombina(
  cliente: { nome?: string | null; telefone?: string | null },
  id: Identificacao
): boolean {
  const fone = digitos(cliente.telefone)
  if (!fone.endsWith(id.fim)) return false

  const nomeCliente = achatar(cliente.nome ?? "")
  const nomeTitulo = achatar(id.nome)
  if (!nomeCliente || !nomeTitulo) return false

  if (nomeCliente.startsWith(nomeTitulo) || nomeTitulo.startsWith(nomeCliente)) return true

  // Primeiro nome em comum já basta quando o telefone bate: é a
  // combinação que a equipe usa para falar de alguém.
  const primeiroCliente = nomeCliente.split(/\s+/)[0]
  const primeiroTitulo = nomeTitulo.split(/\s+/)[0]
  return Boolean(primeiroCliente) && primeiroCliente === primeiroTitulo
}

/**
 * Acha o cliente de um título numa lista já carregada.
 *
 * Devolve `null` quando nenhum bate — e também quando mais de um bate,
 * porque aí a convenção não desempatou e chutar seria pior que
 * devolver nada.
 */
export function clienteDoTitulo<T extends { nome?: string | null; telefone?: string | null }>(
  titulo: string,
  clientes: readonly T[]
): T | null {
  const id = identificacaoDoTitulo(titulo)
  if (!id) return null

  const candidatos = clientes.filter((c) => clienteCombina(c, id))
  return candidatos.length === 1 ? candidatos[0] : null
}

/**
 * Mesmo nome de pessoa, escrito de outro jeito?
 *
 * Serve para casar o destinatário que o DJEN manda ("MARCIA VALERIA
 * FELIX DOS SANTOS") com o cliente cadastrado. Exige nome completo
 * igual, sem acento e sem caixa: aqui não há os 4 dígitos para
 * desempatar, então afrouxar para "primeiro nome bate" ligaria a
 * intimação de uma Maria à pasta de outra.
 */
export function mesmoNome(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = achatar(a ?? "").replace(/\s+/g, " ")
  const y = achatar(b ?? "").replace(/\s+/g, " ")
  return Boolean(x) && x === y
}
