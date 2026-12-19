Área tracejada de anexo (DFD, ATA, PCA, documentos do processo, brasão); mostra o arquivo com o botão de remover depois de escolhido.

```jsx
<FileUpload file={dfd} onChange={setDfd} onArquivo={setArquivo} placeholder="Clique para selecionar o DFD ou arraste o arquivo aqui" accept=".pdf,.docx,.doc" />
```

- **Escolher ou soltar:** os dois caminhos entregam o arquivo do mesmo jeito (`onChange` com o nome, `onArquivo` com o `File`). Arrastar sobre a área a destaca em royal; soltar não deixa o navegador abrir o arquivo no lugar da página.
- **Formatos:** a área lista as extensões de `accept` ("PDF, DOCX, DOC"). A recusa de formato é da tela, com a mensagem dela, e depois do servidor: o kit entrega todo arquivo.
- `ariaLabel` nomeia o campo quando o texto da área não basta. Para um botão em vez da área, use `FileButton`.
