#!/bin/bash
# A árvore deste commit já passou inteira pelo CI? (decisões 184 e 185)
#
#     arvore_testada.sh nome       escreve o nome do comprovante desta árvore
#     arvore_testada.sh procurar   escreve "sim" quando uma execução verde a testou, ou "nao"
#     arvore_testada.sh retirar    apaga do checkout do CI os textos que o nome não conta
#
# O comprovante é um artefato com o hash da árvore no nome, guardado por poucos dias. Ele só vale se a execução que o
# guardou terminou verde e saiu deste repositório, não de um fork. Na dúvida ou em qualquer erro a resposta é "nao",
# e os testes rodam.
set -uo pipefail

# O que nenhum build ou teste lê. É a lista do que sai: pasta nova conta sozinha.
textos=('(literal).claude' '(literal).agents' '(literal)skills' '(literal)skills-lock.json' '(glob)docs/**/*.md' '(glob)*.md')

nome="arvore-$(git ls-files -s -- . "${textos[@]/#(/:(exclude,}" | git hash-object --stdin)" || exit 1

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
  retirar)
    [ "${CI:-}" = true ] || { echo "Só no CI: apaga arquivos do checkout" >&2; exit 1; }
    git ls-files -z -- "${textos[@]/#/:}" | xargs -0 rm -f
    ;;
  *) sed -n '2,11p' "$0"; exit 1 ;;
esac
