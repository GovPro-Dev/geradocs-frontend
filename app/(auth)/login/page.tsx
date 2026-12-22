"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import geradocsLogo from "@/public/geradocs-logo-white.svg";
import govproLogo from "@/public/govpro-logo-white.svg";

import { FaixaDaMarca, FaixasDeCanto } from "@/components/shared/marca";
import { Button, FormField, InfoBanner, Input, ValidationMsg } from "@/components/ui";
import { IconArrowRight, IconCheckCircle } from "@/components/ui/icons";
import { sessaoTerminouPorPrazo } from "@/lib/api/client";
import { useLogin, useRecuperarSenha, useSessao } from "@/lib/api/hooks";
import { rotaInicial } from "@/lib/auth/acesso";
import { IDENTIFICADOR, mensagemCredencialRecusada } from "@/lib/auth/identificador";

export default function Login() {
  const router = useRouter();
  const sessao = useSessao();
  const login = useLogin();
  const recuperar = useRecuperarSenha();

  const [identificador, setIdentificador] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [modoRecuperar, setModoRecuperar] = useState(false);
  const [emailRecuperar, setEmailRecuperar] = useState("");
  const [recuperado, setRecuperado] = useState(false);
  // Lido uma vez, ao abrir: a sessão caiu por prazo com a tela aberta.
  const [sessaoExpirada] = useState(sessaoTerminouPorPrazo);

  // Já logado → vai direto para o app (efeito, nunca durante o render).
  const perfilLogado = sessao.isSuccess ? sessao.data?.usuario.perfilAcesso : undefined;
  useEffect(() => {
    if (perfilLogado) router.replace(rotaInicial(perfilLogado));
  }, [perfilLogado, router]);

  const entrar = () => {
    setErro("");
    login.mutate(
      { identificador, senha },
      {
        onSuccess: (entrou) => router.replace(rotaInicial(entrou.usuario.perfilAcesso)),
        onError: (e) =>
          setErro(e instanceof Error ? e.message : mensagemCredencialRecusada()),
      },
    );
  };

  return (
    <div className="flex min-h-dvh flex-col bg-navy">
      {/* Fundo institucional navy→petroleum (fixo — nunca rola), padrão flat do DS */}
      <div className="pointer-events-none fixed inset-0 gradient-hero" aria-hidden />
      <div
        className="pointer-events-none fixed top-[-18%] left-1/2 size-[600px] -translate-x-1/2 rounded-full bg-royal/10 blur-3xl"
        aria-hidden
      />
      <FaixasDeCanto />

      {/* Conteúdo central — marca + card, centralizados no espaço disponível */}
      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 py-4">
        {/* Marca do produto — logo oficial, a faixa da marca e o slogan */}
        <div className="mb-6 flex flex-col items-center text-center">
          <Image
            src={geradocsLogo}
            alt="GeraDocs"
            width={227}
            height={48}
            priority
            className="h-12 w-auto object-contain"
          />
          <p className="m-0 mt-3 font-marca text-2xs font-semibold tracking-slogan text-on-dark-65 uppercase">
            Contratações públicas inteligentes
          </p>
          <FaixaDaMarca className="mt-4 w-80" />
        </div>

        {/* Card de login */}
        <div className="w-full max-w-md rounded-card border border-on-dark-border bg-surface p-6 sm:p-7">
          {!modoRecuperar ? (
            <>
              <h1 className="m-0 text-center font-display text-lg font-extrabold tracking-tight text-text-1">
                Acesse sua conta
              </h1>
              <p className="m-0 mt-1 mb-5 text-center text-sm text-balance text-text-3">
                Documentos da contratação pública, conforme a Lei 14.133/21.
              </p>

              <div className="flex flex-col gap-3.5">
                {sessaoExpirada && (
                  <InfoBanner>Sua sessão expirou. Entre novamente para continuar.</InfoBanner>
                )}
                <FormField label={IDENTIFICADOR.rotulo}>
                  <Input
                    value={identificador}
                    onChange={(e) =>
                      setIdentificador(IDENTIFICADOR.formata(e.target.value))
                    }
                    onKeyDown={(e) => e.key === "Enter" && entrar()}
                    placeholder={IDENTIFICADOR.placeholder}
                    inputMode={IDENTIFICADOR.inputMode}
                    autoComplete={IDENTIFICADOR.autoComplete}
                  />
                </FormField>
                <FormField label="Senha">
                  <Input
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && entrar()}
                    type="password"
                    placeholder="Sua senha"
                    autoComplete="current-password"
                  />
                </FormField>

                {erro && <ValidationMsg type="error" msg={erro} />}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setModoRecuperar(true);
                      setErro("");
                      setRecuperado(false);
                    }}
                    className="cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-royal"
                  >
                    Esqueci minha senha
                  </button>
                </div>

                <p id="motivo-entrar" className="sr-only">
                  Informe {IDENTIFICADOR.rotulo.toLowerCase()} e senha para entrar.
                </p>
                <Button
                  size="lg"
                  className="w-full font-bold"
                  icon={<IconArrowRight size={15} strokeWidth={2.5} />}
                  disabled={
                    login.isPending || identificador.trim() === "" || senha === ""
                  }
                  ariaDescribedBy="motivo-entrar"
                  onClick={entrar}
                >
                  {login.isPending ? "Entrando..." : "Entrar"}
                </Button>
              </div>

            </>
          ) : recuperado ? (
            <div className="flex flex-col items-center py-4 text-center">
              <span className="flex text-success">
                <IconCheckCircle size={40} strokeWidth={2} />
              </span>
              <h1 className="m-0 mt-3 font-display text-lg font-extrabold text-text-1">
                Verifique seu e-mail
              </h1>
              <p className="m-0 mt-1 mb-5 text-sm text-text-3">
                Se houver uma conta associada, enviamos as instruções para
                redefinir a senha.
              </p>
              <Button
                variant="secondary"
                onClick={() => setModoRecuperar(false)}
              >
                Voltar ao login
              </Button>
            </div>
          ) : (
            <>
              <h1 className="m-0 font-display text-lg font-extrabold tracking-tight text-text-1">
                Recuperar senha
              </h1>
              <p className="m-0 mt-1 mb-5 text-sm text-text-3">
                Informe o e-mail cadastrado e enviaremos as instruções de
                redefinição.
              </p>
              <div className="flex flex-col gap-4">
                <FormField label="E-mail">
                  <Input
                    value={emailRecuperar}
                    onChange={(e) => setEmailRecuperar(e.target.value)}
                    type="email"
                    placeholder="seu.email@prefeitura.gov.br"
                    autoComplete="email"
                  />
                </FormField>
                <p id="motivo-recuperar" className="sr-only">
                  Informe o e-mail cadastrado para receber as instruções.
                </p>
                <Button
                  size="lg"
                  className="w-full font-bold"
                  disabled={recuperar.isPending || emailRecuperar.trim() === ""}
                  ariaDescribedBy="motivo-recuperar"
                  onClick={() =>
                    recuperar.mutate(emailRecuperar, {
                      onSuccess: () => setRecuperado(true),
                      onError: (e) =>
                        setErro(
                          e instanceof Error
                            ? e.message
                            : "Não foi possível solicitar a recuperação.",
                        ),
                    })
                  }
                >
                  {recuperar.isPending ? "Enviando..." : "Enviar instruções"}
                </Button>
                {erro && <ValidationMsg type="error" msg={erro} />}
                <button
                  type="button"
                  onClick={() => setModoRecuperar(false)}
                  className="cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-royal"
                >
                  ← Voltar ao login
                </button>
              </div>
            </>
          )}
        </div>
      </main>

      {/* Rodapé — proporcional, ancorado ao fim da tela */}
      <footer className="relative z-10 flex flex-col items-center gap-1 px-4 pb-5 text-center">
        {/* O endosso leva ao site da GovPro, na raiz (§126): o login deixa de ser beco sem saída. */}
        <Link
          href="/"
          className="flex items-center gap-2 rounded-sm text-sm text-on-dark-55 no-underline hover:text-on-dark"
        >
          GeraDocs é uma solução
          <Image
            src={govproLogo}
            alt="GovPro"
            width={87}
            height={22}
            className="h-5.5 w-auto object-contain opacity-90"
          />
        </Link>
        <div className="text-xs text-on-dark-40">
          Precisa de ajuda?{" "}
          <a
            href="mailto:contato@govpro.com.br"
            className="font-medium text-on-dark-55 no-underline hover:text-electric"
          >
            contato@govpro.com.br
          </a>
        </div>
        <div className="text-xs text-on-dark-30">
          © 2026 GovPro. Todos os direitos reservados.
        </div>
      </footer>
    </div>
  );
}
