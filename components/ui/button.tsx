import * as React from "react"

import { cn } from "@/lib/utils"

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?:
    | "default"
    | "outline"
    | "secondary"
    | "soft"
    | "ghost"
    | "destructive"
    | "link"
  size?: "default" | "sm" | "lg" | "icon" | "icon-sm"
}

/**
 * O botão fala a língua dos tokens: `--primary` para a ação principal,
 * `--accent` para a versão suave, `--destructive` para o que apaga.
 *
 * Antes cada variante trazia a própria cor crua (`bg-slate-100`,
 * `hover:bg-[#be123c]`), e o botão principal ficava rosa ao passar o
 * mouse numa interface toda naval. Agora trocar `--primary` em
 * globals.css muda todos os botões — como a RFC de design pede.
 *
 * Padrão Apple (11/12/2026): cápsula, sem sombra nem brilho; ao
 * apertar o botão escurece um pouco em vez de encolher. O "outline"
 * virou o botão cinza da Apple: um véu da própria tinta, que funciona
 * sobre o papel, sobre o cartão e no escuro.
 */
const VARIANTES: Record<NonNullable<ButtonProps["variant"]>, string> = {
  default:
    "border-transparent bg-primary text-primary-foreground hover:bg-primary-hover",
  outline:
    "border-transparent bg-foreground/[0.06] text-foreground hover:bg-foreground/[0.1]",
  secondary:
    "border-transparent bg-foreground/[0.06] text-secondary-foreground hover:bg-foreground/[0.1]",
  soft: "border-transparent bg-primary/[0.08] text-primary hover:bg-primary/[0.13]",
  ghost:
    "border-transparent bg-transparent text-foreground/80 hover:bg-foreground/[0.06] hover:text-foreground",
  destructive:
    "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/90",
  link: "h-auto border-transparent bg-transparent p-0 text-primary underline-offset-4 hover:underline",
}

const TAMANHOS: Record<NonNullable<ButtonProps["size"]>, string> = {
  default: "h-9 gap-2 px-4 text-sm",
  sm: "h-8 gap-1.5 px-3 text-[13px]",
  lg: "h-11 gap-2 px-6 text-[15px]",
  icon: "size-9",
  "icon-sm": "size-8",
}

function Button({
  className,
  variant = "default",
  size = "default",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      data-slot="button"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full border font-medium whitespace-nowrap transition-[background-color,color,opacity] duration-150 outline-none select-none active:opacity-75 focus-visible:ring-[3px] focus-visible:ring-ring/45 disabled:pointer-events-none disabled:opacity-40 [&_svg]:shrink-0",
        VARIANTES[variant],
        TAMANHOS[size],
        className
      )}
      {...props}
    />
  )
}

export { Button }
