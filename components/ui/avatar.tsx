import { iniciais } from "@/lib/formatar"
import { cn } from "@/lib/utils"

/**
 * Monograma como o da Apple: as iniciais sobre um cinza quente, sem
 * cor. Antes eram oito tintas por nome (âmbar, rosa, azul…), que
 * pareciam as cores dos times — e no sistema a cor é dos times.
 */
const TINTA = "bg-[#e6dfd8] text-[#3c3640] dark:bg-white/[0.14] dark:text-[#e4dee6]"

const TAMANHOS = {
  xs: "size-6 text-xs",
  sm: "size-8 text-xs",
  md: "size-10 text-[13px]",
  lg: "size-14 text-lg",
  xl: "size-20 text-2xl",
}

export function Avatar({
  nome,
  tamanho = "md",
  className,
}: {
  nome?: string | null
  tamanho?: keyof typeof TAMANHOS
  className?: string
}) {
  const texto = nome?.trim() || ""

  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold tracking-wide select-none",
        TAMANHOS[tamanho],
        texto ? TINTA : "bg-muted text-muted-foreground",
        className
      )}
    >
      {iniciais(texto)}
    </span>
  )
}
