#!/bin/bash
# A árvore deste commit já passou inteira pelo CI? (decisão 184)
#
#     arvore_testada.sh nome       escreve o nome do comprovante desta árvore
#     arvore_testada.sh procurar   escreve "sim" quando uma execução verde a testou, ou "nao"
#
# O comprovante é um artefato com o hash da árvore no nome, guardado por poucos dias. Ele só vale se a execução que o
# guardou terminou verde e saiu deste repositório, não de um fork. Na dúvida ou em qualquer erro a resposta é "nao",
# e os testes rodam.
set -uo pipefail

nome="arvore-$(git rev-parse 'HEAD^{tree}')" || exit 1

case "${1:-}" in
  nome) echo "$nome" ;;
  procurar)
    execucoes="$(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=$nome&per_page=20" --jq '.artifacts[]
      | select(.expired | not) | select(.workflow_run.head_repository_id == .workflow_run.repository_id)
      | .workflow_run.id')" || execucoes=""
    for execucao in $execucoes; do
      fim="$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$execucao" --jq '"\(.path) \(.conclusion)"')" || continue
      if [ "$fim" = ".github/workflows/ci.yml success" ]; then
        echo "Mesma árvore testada em $GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$execucao" >&2
        echo sim
        exit 0
      fi
    done
    echo nao
    ;;
  *) sed -n '2,10p' "$0"; exit 1 ;;
esac
