Form text input; `Textarea` (same file) shares the identical field styling. Lists use `Dropdown`, dates `DateInput` (the native `select` and `type="date"` are not used in the app).

```jsx
<Input placeholder="Ex: Art. 75, II, Lei 14.133/21" />
<Input prefix="R$" value="3.233,33" />
<Input type="password" autoComplete="current-password" />
<Input value={formatCPF(cpf)} disabled title="O CPF não pode ser alterado." />
<Textarea rows={3} placeholder="Descreva a necessidade..." />
```

Props: `prefix` (bold slate prefix, e.g. "R$"), `type` (`text`/`password`/`email`), `autoComplete`, `disabled` (read-only, non-focusable, muted — use for immutable fields like CPF; also silences React's "value without onChange" warning). A `value` field that is not editable must be `disabled` (or have `onChange`).
