Form-section card (ETP editor); `CardPanel` (same file) is the header-row card used for tables and lists.

```jsx
<SectionBlock title="Estimativa das Quantidades" hint="Informe as quantidades estimadas com base no histórico de consumo...">
  ...fields...
</SectionBlock>
<CardPanel title="Processos Recentes" action={<a href="#">Ver todos →</a>}>...table...</CardPanel>
```

`SectionBlock` accepts an optional `action` (for example the save button), shown on the title row so it stays in view without scrolling to the end of the block.
