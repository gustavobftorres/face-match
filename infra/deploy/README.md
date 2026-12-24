# Deploy

Scripts de deploy da implantação na AWS (ADR-015), usados da mesma forma pelo operador e pelo GitHub Actions com os papéis OIDC. Nenhum script contém conta, bucket, host ou domínio: tudo é lido do SSM Parameter Store, onde o Terraform publica as coordenadas.

O que roda dentro da instância (o arquivo Compose e o script de rollout) não fica aqui. Fica em `infra/terraform/modules/backend/instance/` e chega à instância por um documento SSM gerenciado pelo Terraform.

## Arquivos

| Arquivo | Quem usa | Responsabilidade |
|---|---|---|
| `lib.sh` | os demais | Funções comuns: falha com mensagem, checagem de comandos, região, leitura de parâmetros SSM com erro claro quando o parâmetro ainda não existe. |
| `deploy-backend.sh` | operador, CI (papel deploy) | Constrói `apps/backend` (alvo `api`, `linux/amd64`), publica no ECR com o SHA do commit como tag e aciona o documento SSM de deploy na instância. Espera o resultado e imprime a saída remota. |
| `deploy-frontend.sh` | operador, CI (papel deploy) | Lê os `VITE_*` do SSM, roda `npm ci` e `npm run build`, envia ao bucket e invalida o CloudFront. |
| `db-tunnel.sh` | operador | Abre o túnel SSM até o RDS em `127.0.0.1:15432`. |
| `db-owner-run.sh` | somente operador | Executa um comando com as credenciais do dono das migrações no ambiente desse único processo. Recusa rodar em pipeline. |

## Configuração

| Variável | Padrão | Uso |
|---|---|---|
| `AWS_REGION` | região do perfil do AWS CLI | Região do ambiente Terraform. |
| `FACEMATCH_PARAMETER_ROOT` | `/facematch/production` | Raiz dos parâmetros (`/<project>/<environment>`). |
| `FACEMATCH_BUILDX_ARGS` | vazio | Argumentos extras do `docker buildx build`, por exemplo cache do GitHub Actions. |
| `FACEMATCH_ASSET_RETENTION_DAYS` | `30` | Dias que arquivos com hash de builds anteriores permanecem no bucket. |
| `FACEMATCH_DB_LOCAL_PORT` | `15432` | Porta local do túnel. |

Parâmetros lidos, todos criados pelo Terraform:

| Parâmetro | Criado por | Lido por |
|---|---|---|
| `deploy/ECR_REPOSITORY_URL`, `deploy/INSTANCE_ID`, `deploy/DOCUMENT_NAME` | módulo `backend` | `deploy-backend.sh`, `db-tunnel.sh` |
| `deploy/FRONTEND_BUCKET`, `deploy/DISTRIBUTION_ID`, `deploy/SITE_URL` | módulo `edge` | `deploy-frontend.sh` |
| `frontend/VITE_*` | módulo `edge` | `deploy-frontend.sh` |
| `database/HOST`, `database/PORT`, `database/NAME`, `database/IDENTIFIER` | módulo `database` | `db-tunnel.sh`, `db-owner-run.sh` |

Enquanto a distribuição CloudFront não existir, os parâmetros do módulo `edge` não existem. `deploy-frontend.sh` para com `SSM parameter ... does not exist (created together with the CloudFront distribution, which does not exist yet)`. `deploy-backend.sh` publica a imagem, e o rollout na instância é recusado com a lista dos parâmetros que faltam (`HUB_HOSTS`, `APP_BASE_DOMAIN` e os demais derivados da distribuição); nada é iniciado.

## Backend

```bash
infra/deploy/deploy-backend.sh
infra/deploy/deploy-backend.sh --roll-only --tag <sha já publicado>
```

1. A tag é o SHA completo do `HEAD`. `apps/backend` precisa estar sem alterações não commitadas, porque as tags do ECR são imutáveis e a tag tem de corresponder ao commit.
2. Se a tag já existe no ECR, a construção é pulada. Isso torna o comando repetível e serve de rollback manual com `--roll-only --tag`. O ECR guarda as dez imagens mais recentes.
3. O rollout é `ssm:SendCommand` com o documento `<prefixo>-deploy-backend` e o único parâmetro `ImageTag`. O script acompanha a execução e falha se o estado final não for `Success`.

Na instância, o documento grava o Compose, o script e as coordenadas do stack, e o script faz o seguinte:

- Renderiza `/opt/facematch/runtime.env` (modo `0600`, dono root) a partir dos parâmetros do caminho do backend. Recusa o deploy, listando só os nomes, quando algum valor ainda é `CHANGE_ME`, quando falta um parâmetro obrigatório, quando existe `DATABASE_ADMIN_URL` ou quando um valor tem quebra de linha ou aspas simples ou termina em barra invertida (o Compose não conseguiria ler a linha).
- Baixa a imagem antes de mexer no stack. Se o pull falhar, o que está rodando não é tocado.
- Sobe com `docker compose up --wait` e espera os healthchecks dos três serviços.
- Em falha, imprime o estado e o fim dos logs, restaura a configuração e a tag anteriores e sobe de novo. Isso vale também quando a tag é a mesma e só a configuração mudou: a configuração anterior volta e a pilha sobe com ela. Só fica sem rollback o primeiro deploy da instância. O comando termina com erro nos dois casos, com ou sem rollback, para o pipeline ficar vermelho.

O rollout recria os contêineres da API e do worker. Com uma única instância há alguns segundos de indisponibilidade da API a cada deploy.

Mudanças no Compose, no script remoto ou nos limites de memória só valem depois de um `terraform apply`, que atualiza o documento. O papel de deploy não consegue alterar o que o documento executa.

Migrações não fazem parte do deploy. Quando um commit traz migração, o operador a aplica antes (seção Banco).

## Frontend

```bash
infra/deploy/deploy-frontend.sh --wait
```

- O build usa `VITE_HUB_HOSTS`, `VITE_APP_BASE_DOMAIN` e, se existir, `VITE_GOOGLE_CLIENT_ID` do SSM. `VITE_STANDALONE_CLIENT` e `VITE_API_URL` são passados vazios ao build, porque a API é a mesma origem. Variáveis do processo têm precedência sobre os arquivos `.env*` no Vite (conferido com `loadEnv` do Vite 6.4.6), então um `.env.local` ou `.env.production` na máquina de quem publica não religa o modo de cliente único. O script recusa esses dois nomes se aparecerem como parâmetro do frontend. As demais chaves `VITE_*` de arquivos `.env*` locais ainda entram no build quando não existem no SSM; publique de um checkout limpo.
- `dist/assets` (nomes com hash) vai com `Cache-Control: public,max-age=31536000,immutable`.
- Os demais arquivos (ícones, logos) vão com `max-age=3600` e são removidos do bucket quando saem do build. Arquivos `.md` não são enviados.
- `index.html` é enviado por último, com `no-cache`, quando os arquivos que ele referencia já estão no bucket.
- Arquivos com hash de builds anteriores não são apagados no deploy: uma aba aberta com o `index.html` antigo ainda carrega os pedaços antigos sob demanda (ADR-010). São removidos quando deixam de pertencer ao build atual e não são reenviados há mais de `FACEMATCH_ASSET_RETENTION_DAYS` dias.
- A invalidação é `/*`. A função da SPA reescreve toda rota sem extensão para `/index.html`, então esse é o objeto que importa; o curinga também cobre os arquivos de `max-age=3600`.

## Banco

O RDS é privado. O operador conecta pelo túnel e as migrações são sempre manuais; o pipeline não tem a senha mestre. O roteiro completo, com a verificação obrigatória de `BYPASSRLS`, está em `infra/terraform/modules/database/README.md`.

```bash
infra/deploy/db-tunnel.sh
```

Em outro terminal, a partir de `apps/backend`:

```bash
../../infra/deploy/db-owner-run.sh -- venv/bin/python -m app.db.migrate
../../infra/deploy/db-owner-run.sh -- venv/bin/python -m app.db.provision_context app_runtime
../../infra/deploy/db-owner-run.sh -- sh -c 'psql "$OWNER_URL"'
```

`db-owner-run.sh` lê a senha mestre do Secrets Manager a cada execução, define `PGPASSWORD`, `DATABASE_URL` e `OWNER_URL` apenas para o comando informado e não grava nada em disco. Exige credenciais com acesso ao segredo, que só o operador tem. A URL não leva a senha; o `libpq` a lê de `PGPASSWORD`.

## Verificação local

```bash
for f in infra/deploy/*.sh infra/terraform/modules/backend/instance/*.sh; do bash -n "$f"; done
shellcheck -x -P SCRIPTDIR infra/deploy/*.sh infra/terraform/modules/backend/instance/*.sh
```

Seguindo a convenção de `scripts/ci`, os scripts não têm comentários.
