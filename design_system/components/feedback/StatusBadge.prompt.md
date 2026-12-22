Process status pill with dot; the six statuses and their colors are fixed vocabulary — never invent new ones.

```jsx
<StatusBadge status="em_revisao" size="sm" />
```

Statuses: rascunho, em_revisao, aguardando, aprovado, rejeitado, concluido.

When the authority ended the process without contracting, pass `desfecho` ("Revogado", "Anulado" or "Arquivado"): it replaces the label, in gray. Green is only for a process that finished normally.
