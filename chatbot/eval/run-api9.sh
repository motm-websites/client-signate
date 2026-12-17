#!/bin/sh
# api9: pick mode (chat.mode=pick), 25 s production deadline, three models, both sets. Run from chatbot/.
unset EVAL_LONG_DEADLINE REQUEST_DEADLINE_MS
run() { # tag model think
  echo "=== $1 $2 $(date +%T)"
  if [ -n "$3" ]; then export LLM_THINK=$3; else unset LLM_THINK; fi
  CHAT_MODE=pick LLM_MODEL=$2 node eval/api-eval.js --tag $1 > eval/run-$1.log 2>&1; echo "exit $?"
  CHAT_MODE=pick LLM_MODEL=$2 node eval/api-eval.js --tag $1 --set short > eval/run-$1-short.log 2>&1; echo "exit $?"
}
run api9-granite hf.co/unsloth/granite-4.0-1b-GGUF:Q4_K_M
run api9-qwen qwen3.5:0.8b 0
run api9-minicpm hf.co/openbmb/MiniCPM5-1B-GGUF:Q4_K_M 0
echo "=== done $(date +%T)"
