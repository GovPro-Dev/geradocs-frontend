Caixa de marcar da plataforma, no lugar da nativa. Vai dentro do `<label>` com o texto, como a nativa ia.

```jsx
<label className="flex items-start gap-2">
  <Checkbox checked={ciente} onChange={setCiente} className="mt-0.5" />
  <span>Li o documento e confirmo a conferência.</span>
</label>
```

- **`onChange`** entrega `true` ou `false`, não o evento.
- O `<input type="checkbox">` continua por baixo, invisível: é ele que recebe o clique, o Espaço e o foco, e que o leitor de tela anuncia.
- **Desenho:** caixa `rounded-xs` com borda de 2px; marcada em royal com o check branco; anel de foco royal; desabilitada a 50%.
- `size="md"` (20px) no onboarding; `sm` (16px) no resto. `ariaLabel` quando o texto ao lado não distingue a caixa (listas de itens parecidos).
