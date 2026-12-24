#!/usr/bin/env bash
# Espera todas as partes dos testes desta execução terminarem verdes.
#
#   scripts/ci/esperar_partes.sh "Testes"    segue com todos os "Testes (i/N)" em success
#
# A Cobertura liga junto com os testes e prepara a máquina enquanto eles rodam: com
# `needs: testes` ela só entrava na fila quando a última parte acabava (decisão 186).
#
# Olha os jobs, e não os artefatos: a parte que falhou também envia o dela. Na dúvida (lista
# vazia, incompleta ou erro da API) espera; quem nunca confirma reprova no prazo.
#
# Precisa de `actions: read` no job e do GH_TOKEN.
set -euo pipefail

nome="${1:?Informe o nome do job da matriz}"
passo="${ESPERA_PASSO:-3}"
limite="${ESPERA_LIMITE:-1200}"
fim=$((SECONDS + limite))

# Uma linha por parte: "i N situação conclusão".
partes() {
  gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/jobs?filter=latest&per_page=100" \
    --jq '.jobs[] | [.name, .status, (.conclusion // "-")] | @tsv' \
    | awk -F'\t' -v nome="$nome" '
        index($1, nome " (") == 1 {
          resto = substr($1, length(nome) + 3)
          if (resto !~ /^[0-9]+\/[0-9]+\)$/) next
          split(resto, n, /[\/)]/)
          print n[1], n[2], $2, $3
        }'
}

while [ "$SECONDS" -lt "$fim" ]; do
  if linhas="$(partes)"; then
    ruim="$(awk '$3 == "completed" && $4 != "success"' <<<"$linhas")"
    if [ -n "$ruim" ]; then
      echo "::error::Parte dos testes sem sucesso: $ruim" >&2
      exit 1
    fi
    total="$(awk 'NF {print $2}' <<<"$linhas" | sort -u)"
    verdes="$(awk '$4 == "success" {print $1}' <<<"$linhas" | sort -u | wc -l | tr -d ' ')"
    # Um total só, e o mesmo número de partes verdes.
    if [[ "$total" =~ ^[0-9]+$ ]] && [ "$verdes" -eq "$total" ]; then
      echo "As $total partes terminaram verdes."
      exit 0
    fi
  else
    echo "A API não respondeu; tento de novo." >&2
  fi
  sleep "$passo"
done

echo "::error::As partes dos testes não terminaram em $limite s" >&2
exit 1
