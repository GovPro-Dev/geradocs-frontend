Lista de escolha da plataforma, no lugar do `<select>`. Botão com o valor escolhido e a seta, e a lista de opções logo abaixo.

```jsx
<FormField label="Estado">
  <Dropdown value={uf} onChange={setUf} options={UFS} placeholder="Escolha o estado" />
</FormField>
```

- **`onChange`** entrega o `value` da opção (string), não o evento.
- **Teclado igual ao da lista do sistema:** seta, Enter ou Espaço no botão abre com o foco na opção escolhida (ou na primeira); setas, Home e End andam; digitar as primeiras letras pula para a opção ("es" leva a "Espírito Santo", sem ligar para acento); Enter escolhe; Esc fecha e devolve o foco ao botão sem fechar a janela de fora; Tab fecha e segue.
- Fecha ao clicar fora. `placeholder` aparece em cinza até escolherem. `size="lg"` (48px) acompanha os campos altos do onboarding.
