Campo de data da plataforma, no lugar do `<input type="date">` (que cada navegador desenha de um jeito). `DateTimeInput` (mesmo arquivo) é o mesmo campo com a hora.

```jsx
<DateInput value={abertura} onChange={setAbertura} min={LEI_14133_PUBLICADA} max={dataBrasiliaISO()} />
<DateTimeInput value={coletadoEm} onChange={setColetadoEm} max={dataBrasiliaISO()} />
```

- **Digitar:** a máscara põe as barras sozinha (`07102025` vira `07/10/2025`); colar `2025-10-07` também vale.
- **Valor:** `""`, o ISO (`AAAA-MM-DD` ou `AAAA-MM-DDTHH:mm`) quando a data está completa e existe, ou o texto digitado quando falta algo ou a data não existe. Nunca `""` para texto pela metade: a tela gravaria sem data.
- **Mensagem de formato:** é da tela, com `problemaNaDataDigitada` / `problemaNaDataHoraDigitada` de `lib/calendario.ts` ("Data incompleta. Use dd/mm/aaaa.", "Esta data não existe.").
- **Calendário:** botão ao lado, ou Alt+seta para baixo. Setas andam pelos dias, PageUp/PageDown pelos meses (com Shift, pelos anos), Home/End pela semana; o título troca para meses e anos. Rodapé com Hoje (ou Agora) e Limpar. Esc fecha e devolve o foco ao campo sem fechar a janela de fora.
- **`min` / `max`:** só travam o calendário. O intervalo do que foi digitado é conferido pela tela ou pelo servidor.
- Abre num portal, acima do campo quando não cabe embaixo, e segue o campo ao rolar.
