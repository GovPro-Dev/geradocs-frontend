"use client";

import { AssistenteDeAbertura } from "@/components/processos/assistente-de-abertura";

/**
 * Incorporar um processo que já foi aberto no órgão, fora da plataforma
 * (ADR-103 do back-end). O mesmo assistente do processo novo, com o número e
 * a data de abertura no órgão obrigatórios.
 */
export default function IncorporarProcesso() {
  return <AssistenteDeAbertura modo="incorporar" />;
}
