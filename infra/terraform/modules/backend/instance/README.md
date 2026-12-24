# Arquivos da instância

O que roda dentro da instância do backend. O Terraform embute os dois arquivos, em base64, no documento SSM `<prefixo>-deploy-backend` (`../deploy.tf`). A cada execução o documento os regrava em `/opt/facematch` e chama o script com a tag recebida. Alterar qualquer um deles exige `terraform apply` para atualizar o documento.

## `compose.yaml`

| Serviço | Imagem | Notas |
|---|---|---|
| `redis` | `public.ecr.aws/docker/library/redis:7-alpine` | Sem persistência e sem porta publicada. Só carrega mensagens do Celery; o PostgreSQL guarda o trabalho pendente (ADR-008). Limite de 128 MB. |
| `api` | imagem do ECR na tag do deploy | `./start.sh` (Uvicorn, um worker). Publica somente a porta de origem liberada no security group. |
| `worker` | a mesma imagem | `./start_worker.sh --concurrency 1 --beat`. É o único Beat do ambiente. O arquivo de agenda fica em `/data/celery`. |

- Ambiente: `env_file` aponta para `/opt/facematch/runtime.env`, renderizado do SSM a cada deploy. `REDIS_URL` e `PORT` são fixados pelo Compose.
- Dados: `/opt/facematch/data` montado em `/data` (miniaturas, mídia local, agenda do Beat).
- Keep-alive: a API sobe com `UVICORN_TIMEOUT_KEEP_ALIVE=30`. O CloudFront mantém conexões ociosas com a origem por 5 s (o `origin_keepalive_timeout` do módulo `edge` fica no padrão) e o padrão do Uvicorn também é 5 s; com os dois iguais a origem pode fechar uma conexão no instante em que o CloudFront a reutiliza, o que aparece como 502 esporádico. Com 30 s quem fecha primeiro é sempre o CloudFront.
- Resultados do Celery: todas as tarefas de `app/workers/event_drive_tasks.py` são declaradas com `ignore_result=True`, e o despacho por arquivo repete a opção. O Beat de 5 s portanto não grava resultados no Redis, e a expiração de um dia do backend de resultados não se aplica; a fila só guarda mensagens ainda não consumidas, e as do Beat expiram (30 s para a reconciliação, 10 min para a limpeza). O uso do Redis acompanha a fila pendente, não o tempo de execução.
- Reinício: `unless-stopped`, então os contêineres voltam sozinhos após reiniciar a instância.
- Logs: `json-file`, 20 MB por arquivo, cinco arquivos por contêiner.
- Memória, para um host de 2 GB com 4 GB de swap: API 768 MB (1,5 GB com swap), worker 1 GB (3 GB com swap). Os limites vêm de `stack.env` e são variáveis do módulo, para acompanhar um upgrade para `t3.medium`.
- Healthchecks: `redis-cli ping`; a API responde `openapi.json` em `127.0.0.1` apresentando o segredo de origem do próprio ambiente; o worker responde `celery inspect ping`, atendido pelo processo principal mesmo com uma tarefa longa em andamento.

## `remote-deploy.sh`

Recebe apenas a tag (`^[0-9a-f]{40}$`, validada no documento e de novo no script) e lê as coordenadas de `stack.env`. Fluxo: trava contra deploys simultâneos, renderiza e valida a configuração, baixa a imagem, troca `runtime.env` e `release.env`, sobe com `--wait`, e em falha volta para a tag e a configuração anteriores (com a mesma tag, volta só a configuração). Termina com erro sempre que a tag pedida não ficou saudável. O comportamento detalhado e as mensagens estão em `infra/deploy/README.md`.

Arquivos que ele mantém em `/opt/facematch`, todos de root:

| Arquivo | Conteúdo |
|---|---|
| `stack.env` | Coordenadas não secretas escritas pelo documento: diretórios, caminho de parâmetros, repositório, porta, região, limites. |
| `runtime.env` | Ambiente dos contêineres, com segredos. Modo `0600`. |
| `runtime.env.previous` | Ambiente do deploy anterior, usado no rollback. |
| `release.env` | Tag em execução. |
| `deploy.lock` | Trava. |

O script usa `aws`, `python3`, `docker compose`, `flock` e `install`, todos presentes no Amazon Linux 2023 depois do `user_data`.
