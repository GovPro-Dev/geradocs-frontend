Barra com um segmento por item. Mostra o que conta no progresso e, ao lado, o que é opcional, sem misturar os dois.

```jsx
<ProgressoSegmentado
  rotulo="Documentos do processo concluídos"
  segmentos={[
    { rotulo: "ETP", obrigatorio: true, feito: true },
    { rotulo: "TR", obrigatorio: true, feito: false },
    { rotulo: "Mapa de Riscos", obrigatorio: false, feito: true },
  ]}
/>
```

- **Cores:** obrigatório feito `bg-royal`; obrigatório que falta `bg-royal/25`; opcional feito `bg-slate` (cinza escuro); opcional que falta `bg-border` (cinza claro).
- **Ordem:** os obrigatórios primeiro e os opcionais depois, cada grupo na ordem recebida. Um respiro (`ml-1`) separa os dois grupos.
- **Percentual:** `aria-valuenow` conta só os obrigatórios. O `aria-valuetext` e a dica dizem os dois números ("1 de 2 obrigatórios; 1 de 2 opcionais, que não contam").
- **Só opcionais:** a barra conta os próprios ("2 de 3 opcionais") e segue em cinza.
- **Dica por segmento:** com `rotulo`, o segmento diz "ETP: pronto" ou "Mapa de Riscos: falta (opcional)".
- **Tamanho:** trilha `h-1.5`; largura por `largura` (padrão `w-24`; `w-full` no progresso dos documentos, que acompanha o texto e, nas tabelas, a célula, e no painel de prontidão). Segmento com no mínimo `min-w-1`.
- **Onde:** progresso dos documentos do processo (lista, painel e quadro do processo) e prontidão do órgão, com uma barra por grupo. Para progresso contínuo (seções, análise), use `ProgressBar`.
