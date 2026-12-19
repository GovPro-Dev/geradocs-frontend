Botão que abre a janela de arquivos, para quando a tela mostra um botão e não a área de soltar (`FileUpload`).

```jsx
<FileButton accept={FORMATOS_DE_FOTO} ariaLabel="Escolher foto de perfil" onArquivo={enviar} icon={<IconCamera size={14} />}>
  Trocar foto
</FileButton>
```

- O `<input type="file">` fica escondido e leva o `ariaLabel`; o botão visível é o `Button` do kit (`variant`, `size`, `icon`, `disabled`, `ariaDescribedBy`).
- **`onArquivo`** recebe o `File` escolhido. Cancelar a janela não chama nada. O campo é zerado a cada escolha, para o mesmo arquivo poder vir de novo.
- Quem confere formato e tamanho é a tela, com a mensagem dela, e depois o servidor.
