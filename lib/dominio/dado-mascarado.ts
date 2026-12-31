import type { components } from "@/lib/api/gerado/v1"
import type { DadoMascarado } from "@/lib/types"

/** Os dados pessoais que a máscara tira antes do envio à IA, como a tela os chama (PersonalDataMask do back-end). */

type TipoNaApi = components["schemas"]["SegmentationAiDetection"]["kind"]

const TIPOS: Record<TipoNaApi, DadoMascarado["tipo"]> = {
  CPF: "cpf",
  RG: "rg",
  REGISTRATION: "matricula",
  BANK_ACCOUNT: "conta",
  EMAIL: "email",
  PHONE: "telefone",
  OAB: "oab",
}

export const tipoDoDado = (daApi: string): DadoMascarado["tipo"] => TIPOS[daApi as TipoNaApi] ?? "outro"

export const ROTULO_DO_DADO: Record<DadoMascarado["tipo"], string> = {
  cpf: "CPF",
  rg: "RG",
  matricula: "Matrícula",
  conta: "Conta bancária",
  email: "E-mail",
  telefone: "Telefone",
  oab: "OAB",
  outro: "Dado pessoal",
}

/** "[CONTA BANCÁRIA]" vira "Conta bancária": o marcador do texto enviado, como a tela o chama. */
export function rotuloDoMarcador(marcador: string): string {
  const nome = marcador.replace(/[[\]]/g, "").toLocaleLowerCase("pt-BR")
  return Object.values(ROTULO_DO_DADO).find((rotulo) => rotulo.toLocaleLowerCase("pt-BR") === nome) ?? marcador
}
