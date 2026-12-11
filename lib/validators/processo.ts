import { z } from "zod"
import { EsferaProcessoEnum, ProcessoStatusEnum } from "./enums"

/**
 * Campo de texto opcional que, vindo vazio, precisa virar `null` — não
 * `""`.
 *
 * O formulário manda `""` para todo campo que a pessoa não preencheu,
 * e o insert repassa isso ao Postgres. Numa coluna `text` passa; em
 * `date` e `uuid` o banco recusa ("invalid input syntax for type
 * date"), e o caso não é salvo. Era por isso que abrir um processo
 * sem prazo dava erro genérico de servidor.
 *
 * O conserto fica aqui, e não na rota, porque é a borda onde o dado
 * entra: vale para o POST e para qualquer rota que valide com este
 * schema, sem depender de cada uma lembrar de limpar.
 */
const textoOpcional = z
  .string()
  .optional()
  .transform((v) => {
    const limpo = v?.trim()
    return limpo ? limpo : null
  })

/**
 * O padrão é `ADMINISTRATIVO` porque é onde o caso nasce: requerimento
 * no INSS, identificado por protocolo. Número CNJ, tribunal e vara só
 * passam a existir se houver ação judicial depois do indeferimento —
 * e desde 11/12/2026 não se pedem no formulário: chegam do DJEN junto
 * com a primeira intimação. Os campos seguem aqui porque é o DJEN e a
 * importação que os preenchem.
 */
export const ProcessoSchema = z.object({
  clienteId: z.string().min(1, "Cliente é obrigatório"),
  beneficio: z.string().min(1, "Benefício é obrigatório"),
  esfera: EsferaProcessoEnum.default("ADMINISTRATIVO"),
  numero: textoOpcional,
  protocoloInss: textoOpcional,
  numeroBeneficio: textoOpcional,
  status: ProcessoStatusEnum.default("EM_ANALISE"),
  responsavelId: textoOpcional,
  dataEntrada: textoOpcional,
  dataConclusao: textoOpcional,
  prazo: textoOpcional,
  valorCausa: z.number().optional(),
  tribunal: textoOpcional,
  vara: textoOpcional,
  comarca: textoOpcional,
  observacoes: textoOpcional,
})

/**
 * Registro do protocolo depois de o requerimento ser apresentado no
 * GERID.
 *
 * Schema estreito de propósito: reaproveitar o `ProcessoSchema` num
 * PUT obrigaria a interface a reenviar o processo inteiro só para
 * anotar um número, e qualquer campo desatualizado na tela
 * sobrescreveria o que estava certo no banco.
 */
export const ProtocoloSchema = z.object({
  protocoloInss: z.string().min(3, "Informe o número do protocolo"),
  /** DER — data de entrada do requerimento. */
  dataEntrada: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida")
    .optional(),
})

export type ProtocoloInput = z.infer<typeof ProtocoloSchema>

/**
 * Passe de bastão para quem vai protocolar.
 *
 * `baseLegal` vem da interface porque quem já carregou o painel sabe
 * disso; o servidor reconsultaria as mesmas linhas sem ganho.
 */
export const TarefaProtocoloSchema = z.object({
  /** Ausente, cai no responsável do processo e depois em quem pediu. */
  responsavelId: z.string().uuid("Responsável inválido").optional(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data da tarefa"),
  observacao: z.string().max(500).optional(),
  baseLegal: z.object({
    temVigente: z.boolean(),
    temPdf: z.boolean(),
  }),
})

export type TarefaProtocoloInput = z.infer<typeof TarefaProtocoloSchema>

