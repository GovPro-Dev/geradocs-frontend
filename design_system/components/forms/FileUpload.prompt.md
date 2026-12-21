Área tracejada de anexo (DFD, ATA, PCA, documentos do processo, brasão); mostra o arquivo com o botão de remover depois de escolhido.

```jsx
<FileUpload file={dfd} onChange={setDfd} onArquivo={setArquivo} placeholder="Clique para selecionar o DFD ou arraste o arquivo aqui" accept=".pdf,.docx,.doc" />
```

- **Escolher ou soltar:** os dois caminhos entregam o arquivo do mesmo jeito (`onChange` com o nome, `onArquivo` com o `File`). Arrastar sobre a área a destaca em royal; soltar não deixa o navegador abrir o arquivo no lugar da página.
- **Formatos:** a área lista as extensões de `accept` ("PDF, DOCX, DOC"). A recusa de formato é da tela, com a mensagem dela, e depois do servidor: o kit entrega todo arquivo.
- **Vários arquivos:** com `onArquivos`, a área aceita escolher e soltar mais de um de uma vez e entrega todos, na ordem em que chegaram; ela não vira chip e continua aberta para os seguintes (as versões de um mesmo documento). Quem mostra a lista e o botão de remover é a tela.

```jsx
<FileUpload file={null} onChange={() => undefined} onArquivos={acrescentar} placeholder="Clique ou arraste as versões do TR" />
```

- `ariaLabel` nomeia o campo quando o texto da área não basta. Para um botão em vez da área, use `FileButton`.
