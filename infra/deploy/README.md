# Deploy

Scripts de deploy da implantação na AWS (ADR-015), usados da mesma forma pelo operador e pelo GitHub Actions com os papéis OIDC. Nenhum script contém conta, bucket, host ou domínio: tudo é lido do SSM Parameter Store, onde o Terraform publica as coordenadas.

O que roda dentro da instância (o arquivo Compose e o script de rollout) não fica aqui. Fica em `infra/terraform/modules/backend/instance/` e chega à instância por um documento SSM gerenciado pelo Terraform.

## Arquivos

| Arquivo | Quem usa | Responsabilidade |
|---|---|---|
| `lib.sh` | os demais | Funções comuns: falha com mensagem, checagem de comandos, região, leitura de parâmetros SSM com erro claro quando o parâmetro ainda não existe. |
| `deploy-backend.sh` | operador, CI (papel deploy) | Constrói `apps/backend` (alvo `api`, `linux/amd64`), publica no ECR com o SHA do commit como tag e aciona o documento SSM de deploy na instância. Espera o resultado e imprime a saída remota. |
| `deploy-frontend.sh` | operador, CI (papel deploy) | Lê os `VITE_*` do SSM, roda `npm ci` e `npm run build`, envia ao bucket e invalida o CloudFront. O CI usa as fases separadas: `--print-env` só imprime as variáveis de build e `--publish <dist>` publica um diretório já construído, sem executar `npm`. |
| `github-gate.sh` | CI (`deploy.yml`) | Condições para publicar sem aprovação: `protected` exige em `main` um pull request com ao menos uma aprovação, o check `CI Pipeline` e o bloqueio de force-push; `wait-ci` espera o CI do commit; `require-green` exige que o CI do commit já tenha terminado com sucesso; `latest-green` acha o commit mais novo de `main` com CI verde. Um erro da API do GitHub é repetido até quatro vezes e depois é fatal, nunca tratado como "não está verde". |
| `plan-release.sh` | CI (`deploy.yml`) | Decide quais componentes um commit precisa publicar, comparando com o último commit publicado de cada um. Só aceita commits que pertencem a `main`. |
| `github-deployment.sh` | CI (`deploy.yml`) | Lê e grava o último commit publicado de cada componente como um deployment do GitHub (`production-backend`, `production-frontend`). |
| `db-tunnel.sh` | operador | Abre o túnel SSM até o RDS em `127.0.0.1:15432`. |
| `db-owner-run.sh` | somente operador | Executa um comando com as credenciais do dono das migrações no ambiente desse único processo. Recusa rodar em pipeline. |

## Configuração

| Variável | Padrão | Uso |
|---|---|---|
| `AWS_REGION` | região do perfil do AWS CLI | Região do ambiente Terraform. |
| `FACEMATCH_PARAMETER_ROOT` | `/facematch/production` | Raiz dos parâmetros (`/<project>/<environment>`). |
| `FACEMATCH_BUILDX_ARGS` | vazio | Argumentos extras do `docker buildx build`. O pipeline não usa; o cache de camadas vem de `--registry-cache`. |
| `FACEMATCH_SOURCE_ROOT` | o próprio repositório | Outro checkout do repositório a construir (rollback para um commit antigo). Os scripts e os arquivos de instância comparados com o documento continuam sendo os deste checkout. |
| `FACEMATCH_ASSET_RETENTION_DAYS` | `30` | Dias que arquivos com hash de builds anteriores permanecem no bucket. |
| `FACEMATCH_DB_LOCAL_PORT` | `15432` | Porta local do túnel. |

Parâmetros lidos, todos criados pelo Terraform:

| Parâmetro | Criado por | Lido por |
|---|---|---|
| `deploy/ECR_REPOSITORY_URL`, `deploy/INSTANCE_ID`, `deploy/DOCUMENT_NAME` | módulo `backend` | `deploy-backend.sh`, `db-tunnel.sh` |
| `deploy/ECR_CACHE_REPOSITORY_URL` | módulo `backend` | `deploy-backend.sh --registry-cache` |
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

Antes de construir ou acionar a instância, `deploy-backend.sh` lê o documento de deploy e confere se ele carrega exatamente o `compose.yaml` e o `remote-deploy.sh` deste checkout. Se o Terraform ainda não foi aplicado depois de uma mudança nesses arquivos, o script para com `the deploy document ... does not carry the instance files of this checkout` e nada é enviado à instância. Um deploy nunca roda arquivos de instância desatualizados em silêncio.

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

## Deploy contínuo (GitHub Actions)

Produção acompanha `main`: depois que um PR é mesclado e o pipeline de CI daquele commit passa, o backend é publicado se o backend mudou e o frontend se o frontend mudou. Tudo fica desligado até a variável `AWS_DEPLOY_ROLE_ARN` existir, e ela só deve ser criada depois dos pré-requisitos abaixo.

### Pré-requisito: regra de merge em `main`

O job de deploy não pede aprovação. Quem consegue colocar um commit em `main` publica em produção, então a regra de merge é o controle. Hoje `main` não tem proteção nem ruleset, e mais de uma conta tem permissão de escrita. Crie o ruleset antes de ligar o deploy; o próprio workflow confere (`github-gate.sh protected`) e se recusa a publicar sem ele.

O ruleset exige pull request com uma aprovação e aprovação do último push, o check `CI Pipeline` vindo do GitHub Actions, e bloqueia force-push e exclusão do branch. Só o papel de administrador do repositório pode contornar, e apenas por pull request:

```bash
REPO=gustavobftorres/face-match
gh api --method POST "repos/$REPO/rulesets" --input - <<'JSON'
{
  "name": "main",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "bypass_actors": [
    { "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "pull_request" }
  ],
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    {
      "type": "pull_request",
      "parameters": {
        "required_approving_review_count": 1,
        "dismiss_stale_reviews_on_push": true,
        "require_code_owner_review": false,
        "require_last_push_approval": true,
        "required_review_thread_resolution": false
      }
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": false,
        "required_status_checks": [{ "context": "CI Pipeline", "integration_id": 15368 }]
      }
    }
  ]
}
JSON
gh api "repos/$REPO/rules/branches/main" --jq '.[].type'
```

`15368` é o ID do app GitHub Actions (`gh api apps/github-actions --jq .id`) e `5` é o papel de administrador do repositório. A última chamada deve listar `deletion`, `non_fast_forward`, `pull_request` e `required_status_checks`. O comando não foi executado a partir deste repositório; confira o resultado em Settings → Rules.

### Workflows

| Workflow | Gatilho | O que faz |
|---|---|---|
| `ci.yml` | pull requests e push em `main` | Só verifica. Não pede `id-token` nem credenciais em nenhum job, então pull requests de forks e do Dependabot nunca avaliam um job de deploy. |
| `deploy.yml` | push em `main`; `workflow_dispatch`; chamado por `terraform.yml` | Espera o CI daquele commit, decide o que publicar, constrói e publica. |
| `terraform.yml` | push em `main` que toque `infra/terraform/**`; `workflow_dispatch` | Opcional e desligado por padrão. `Plan` e `Apply` no ambiente `production`, depois chama `deploy.yml`. |

O deploy é disparado pelo próprio push em `main` e espera o resultado do CI consultando a execução do `ci.yml` para aquele commit (`event = push`, `branch = main`), que não pode ser forjada a partir de outro branch. As alternativas foram descartadas: um job de deploy dentro do `ci.yml` colocaria um pedido de `id-token: write` em um workflow que roda em pull requests, e `workflow_run` roda com o `sub` de `main` mesmo quando o CI que o disparou veio de um pull request. Nenhum workflow usa `pull_request_target`. Um CI cancelado (substituído por um push mais novo) encerra o deploy daquele commit sem erro.

Jobs do `deploy.yml`:

| Job | Credenciais | Código que executa |
|---|---|---|
| `Plan release` | `id-token`, leitura de Actions e de deployments; papel de deploy só para ler os parâmetros `VITE_*` | Somente os scripts de `infra/deploy` do commit de `main` que disparou o workflow. Confere o ruleset, espera o CI, decide o alvo e o plano preliminar. |
| `Build frontend` | nenhuma (`contents: read`) | `npm ci` e `vite build` do commit alvo. É o único job que executa código de build do repositório e não tem AWS, `id-token`, escrita de deployments nem o token de runtime do Actions. Entrega `dist` como artefato. |
| `Deploy to production` | `id-token`, escrita de deployments; papel de deploy | Somente os scripts de `infra/deploy` de `main`. Segura o grupo `production-deploy`, refaz o plano, publica o backend, depois o frontend, e grava os deployments. |

A construção da imagem do backend acontece dentro do BuildKit, no job de deploy. O `docker buildx build` do script não passa `--secret`, `--ssh` nem `--build-arg`, e o Dockerfile não declara montagens de segredo, então os passos `RUN` não enxergam o ambiente do runner, as credenciais da AWS nem o token do GitHub. O build de produção não lê nem grava o cache compartilhado do GitHub Actions (`type=gha`), que outros workflows do repositório também escrevem, e por isso o job não recebe o token de runtime do Actions. O cache de camadas fica em um repositório ECR separado, `<prefixo>-backend-cache` (tag `api`, tags mutáveis, manifestos substituídos expiram em um dia), em que só o papel de deploy grava; a instância não tem acesso a ele. `deploy-backend.sh --registry-cache` liga esse cache e exige um builder `docker-container`, que o workflow cria; o operador pode omitir a opção.

Todas as actions dos dois workflows novos e do job `Infra` do CI estão fixadas pelo SHA completo do commit, com a versão no fim da linha, formato que o Dependabot atualiza.

### O que é publicado

`plan-release.sh` não compara com o commit anterior do push. Compara com o último commit publicado de cada componente, gravado como deployment do GitHub. Um push cujo pipeline falhou, foi cancelado ou foi substituído por outro mais novo não perde mudanças: a execução seguinte publica tudo o que mudou desde o último deploy bem-sucedido. Por isso o filtro não usa o `dorny/paths-filter` do CI, que compara com o commit anterior do evento.

| Componente | Caminhos |
|---|---|
| backend | o que entra na imagem (`apps/backend/.dockerignore`): `app/`, `scripts/`, `requirements*.txt`, `start.sh`, `start_worker.sh`, mais `Dockerfile` e `.dockerignore`; e os arquivos de instância `infra/terraform/modules/backend/instance/` e `infra/terraform/modules/backend/deploy.tf` |
| frontend | `apps/frontend/` |

O filtro `docker` do `ci.yml` usa a mesma lista de entradas da imagem. Ao mudar o `.dockerignore`, atualize os dois.

O plano é calculado duas vezes. A primeira, em `Plan release`, decide se o frontend precisa ser construído. A segunda é o primeiro passo do job que segura `production-deploy`, e é a que vale: se outro deploy terminou enquanto este esperava, o resultado já reflete isso. Sem deployment gravado, o componente é publicado. Se o commit gravado é mais novo que o alvo, o componente é pulado, então reexecutar uma execução antiga não volta produção no tempo. Se o segundo plano pedir o frontend e ele não tiver sido construído, o job falha pedindo uma nova execução. Backend vem sempre antes do frontend, e uma falha no backend impede o frontend. O grupo `production-deploy` não cancela execuções em andamento.

### Mudanças em `infra/`

- `infra/deploy/**` e documentação: nada é publicado.
- Arquivos de instância (`modules/backend/instance/`, `deploy.tf`): contam como mudança do backend, e esse deploy espera o Terraform. `deploy-backend.sh` falha fechado enquanto o documento na AWS não carregar os arquivos do repositório; a execução vermelha nesse intervalo é esperada. Depois do `terraform apply`, rode o workflow `Deploy` manualmente com `components = auto` (ou deixe o `terraform.yml` chamá-lo, se estiver ligado). Ele publica o commit mais novo de `main` com CI verde, o que inclui commits posteriores que também ficaram esperando. Se o commit a publicar não for o commit de onde o workflow roda (o caso do deploy chamado pelo `terraform.yml` e do disparo manual sem `sha`) e os arquivos de instância diferirem entre os dois, o plano falha em vez de parear a imagem nova com arquivos de instância antigos; rode o `Deploy` de novo a partir do `main` atual.
- `stack.env` (limites de memória, portas, caminhos) não entra nessa conferência. Ele é gerado pelo Terraform a partir de variáveis que não estão no repositório (`terraform.tfvars`), então o script não tem como recalculá-lo; o documento sempre carrega o que o último apply calculou. Uma mudança só de variável chega à instância no primeiro deploy do backend depois do apply.
- Parâmetros `VITE_*` alterados pelo Terraform (domínio, `google_client_id`) não disparam nada: depois do apply, rode `Deploy` com `components = frontend`.
- Outras dependências entre aplicação e infraestrutura (um parâmetro novo do backend, por exemplo) não são detectáveis: mescle e aplique a infraestrutura antes do código que depende dela.

### Redeploy e rollback manuais

Actions → Deploy → Run workflow, sempre a partir de `main`:

- `sha` vazio e `components = auto`: publica o que estiver pendente no commit mais novo de `main` com CI verde.
- `sha` vazio e `backend`, `frontend` ou `both`: força o redeploy desse mesmo commit.
- `sha` preenchido: publica aquele commit (rollback). O commit precisa pertencer a `main` e o CI do push dele em `main` precisa ter terminado com sucesso (`github-gate.sh require-green`): um commit que ficou vermelho, ou cuja execução de CI o GitHub já não lista, não pode ser publicado à mão. Os scripts e os arquivos de instância usados são os de `main`; só o código da aplicação vem do commit pedido. A imagem do backend é reaproveitada se ainda estiver no ECR (dez mais recentes) e reconstruída se não estiver.

Um rollback é temporário: o próximo push em `main` volta a publicar o que mudou desde o commit do rollback. Para manter a versão antiga, reverta o commit em `main`.

### Variáveis do repositório

Nenhuma é segredo, e os valores aparecem nos logs, que são públicos.

| Variável | Valor | Liga |
|---|---|---|
| `AWS_REGION` | região do ambiente | os dois workflows |
| `AWS_DEPLOY_ROLE_ARN` | saída `deploy_role_arn` | o deploy contínuo |
| `FACEMATCH_PARAMETER_ROOT` | opcional; só se a raiz não for `/facematch/production` | |
| `TERRAFORM_PLAN_ROLE_ARN`, `TERRAFORM_APPLY_ROLE_ARN`, `TERRAFORM_STATE_BUCKET`, `TERRAFORM_TFVARS` | ver "Terraform no pipeline" | o workflow `Terraform` (opcional) |

A partir de `infra/terraform/envs/production`, depois de criar o ruleset, de aplicar o Terraform com o `github_subject_prefix` correto e de a distribuição CloudFront existir:

```bash
REPO=gustavobftorres/face-match
gh variable set AWS_REGION --repo "$REPO" --body "$(aws configure get region)"
gh variable set AWS_DEPLOY_ROLE_ARN --repo "$REPO" --body "$(terraform output -raw deploy_role_arn)"
```

Para desligar o deploy contínuo: `gh variable delete AWS_DEPLOY_ROLE_ARN --repo "$REPO"`.

### Enquanto o CloudFront não existe

Com `AWS_DEPLOY_ROLE_ARN` ausente nada roda. Se a variável for definida antes da distribuição existir, as execuções falham sem alterar produção: `Plan release` para ao ler os parâmetros `VITE_*` (`created together with the CloudFront distribution, which does not exist yet`), e um deploy só de backend, depois de publicar a imagem no ECR, é recusado na instância por faltarem `HUB_HOSTS` e `APP_BASE_DOMAIN`, antes de tocar na pilha. Nenhum deployment é gravado, então a primeira execução depois que a distribuição existir publica tudo.

### Ambiente `production` e aprovação

O job `Deploy to production` não declara `environment`, então assume o papel de deploy pelo `sub` de `main` (`<github_subject_prefix>:ref:refs/heads/main`) e não espera aprovação. Com o revisor obrigatório do ambiente `production`, cada merge ficaria parado até alguém aprovar, o que desfaz o deploy contínuo. Para exigir aprovação em cada deploy, acrescente `environment: production` aos jobs `prepare` e `release` de `.github/workflows/deploy.yml`; o papel já confia nesse `sub`.

O que isso significa na prática, com o repositório público:

- Pull request de fork ou do Dependabot: só o `ci.yml` roda, e ele não pede `id-token`. O `sub` seria `pull_request`, em que nenhum papel confia.
- Pull request ou push de um branch do próprio repositório, mesmo alterando os workflows: o `sub` é `pull_request` ou `ref:refs/heads/<branch>`. Nenhum papel é assumível.
- `workflow_dispatch` exige permissão de escrita. Disparado de outro branch, tem o `sub` desse branch e falha; disparado de `main`, só publica commits que pertencem a `main`.
- Quem consegue colocar um commit em `main` publica em produção sem segunda aprovação. Com o ruleset, isso exige um pull request aprovado por outra pessoa e o CI verde; sem o ruleset, qualquer conta com escrita publicaria com um push direto, e por isso ele é pré-requisito.
- O plan e o apply do Terraform e o papel de migração só são assumíveis no ambiente `production`, com aprovação.

### Terraform no pipeline (opcional, desligado)

O padrão é aplicar pela máquina do operador (`infra/terraform/README.md`). O repositório é público, então um plano rodado no Actions fica público: IDs de recursos, ARNs com o número da conta, endereços. Valores sensíveis aparecem mascarados. O workflow `Terraform` não faz nada enquanto `TERRAFORM_PLAN_ROLE_ARN`, `TERRAFORM_APPLY_ROLE_ARN` e `TERRAFORM_STATE_BUCKET` não existirem.

Em pull requests, independente disso, o job `Infra` do CI roda `scripts/ci/infra-checks.sh` (shellcheck, actionlint, `terraform fmt`, `validate` e `terraform test`), sem credenciais, e entra no `CI Pipeline`.

Se for ligado:

- `Plan` roda no ambiente `production`: a primeira aprovação autoriza assumir o papel de plan, que lê o estado. O plano sai no log e no resumo, com um digest.
- `Apply` também roda no ambiente `production`: a segunda aprovação acontece depois de ler o plano. O job planeja de novo e só aplica se o digest for igual ao revisado; se o estado mudou nesse intervalo, falha e pede nova execução. O arquivo de plano nunca vira artefato, porque contém valores sensíveis.
- Depois do apply, o workflow chama `deploy.yml` para o commit mais novo de `main` com CI verde.
- `TERRAFORM_TFVARS` é impressa no log público a cada execução. Nunca coloque um segredo nela, e regrave-a sempre que o `terraform.tfvars` local mudar, ou o plano vai propor desfazer a diferença.

```bash
gh variable set TERRAFORM_PLAN_ROLE_ARN --repo "$REPO" --body "$(terraform output -raw terraform_plan_role_arn)"
gh variable set TERRAFORM_APPLY_ROLE_ARN --repo "$REPO" --body "$(terraform output -raw terraform_apply_role_arn)"
gh variable set TERRAFORM_STATE_BUCKET --repo "$REPO" --body "$(terraform -chdir=../../bootstrap output -raw state_bucket_name)"
gh variable set TERRAFORM_TFVARS --repo "$REPO" < terraform.tfvars
```

As migrações do banco continuam manuais e fora do pipeline.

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
