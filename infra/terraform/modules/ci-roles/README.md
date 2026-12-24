# Módulo ci-roles

Papéis IAM assumidos pelo GitHub Actions com OIDC, sem chaves de longa duração. O provedor OIDC é criado em `bootstrap/` e consultado aqui pela URL. Toda confiança exige audiência `sts.amazonaws.com` e um `sub` exato do repositório configurado.

## Arquivos

`main.tf` (confiança, papéis e políticas), `variables.tf`, `outputs.tf`, `versions.tf`, `tests/`.

## Papéis

| Papel | Quem assume (`sub`) | Permissões |
|---|---|---|
| `<prefixo>-github-deploy` | `ref:refs/heads/main` ou `environment:production` | Sincronizar o bucket do frontend; criar e consultar invalidações nesta distribuição; push no repositório ECR das imagens e no repositório do cache de build; `ssm:SendCommand` somente com o documento `<prefixo>-deploy-backend` nesta instância, leitura desse documento (`ssm:GetDocument`, para o script de deploy detectar arquivos de instância não aplicados) e leitura do resultado; leitura dos parâmetros `frontend/*` e `deploy/*`. |
| `<prefixo>-github-terraform-plan` | somente `environment:production` | Leitura do estado, escrita só do arquivo de lock, e ações de leitura dos serviços usados. |
| `<prefixo>-github-terraform-apply` | somente `environment:production` | Escrita do estado e gestão dos recursos do projeto, inclusive o RDS e o ciclo de vida do segredo mestre (sem ler o valor). |
| `<prefixo>-github-migrate` | somente `environment:production` | `ssm:StartSession` nesta instância com o documento `AWS-StartPortForwardingSessionToRemoteHost`; retomar e encerrar apenas as próprias sessões; leitura dos parâmetros de conexão do banco. Com `allow_ci_master_secret_read = true`, também `GetSecretValue` no segredo mestre deste banco. |

Os sujeitos são montados a partir de `github_subject_prefix`, o `sub_claim_prefix` que a API do GitHub devolve para o repositório (`gh api repos/<dono>/<repo>/actions/oidc/customization/sub`). Em repositórios com sujeitos imutáveis ele traz os IDs (`repo:<dono>@<id>/<repo>@<id>`); o formato clássico `repo:<dono>/<repo>` também é aceito. Um job que declara `environment: production` recebe o `sub` do ambiente, não o do branch; por isso o papel de deploy aceita os dois: o deploy contínuo roda sem ambiente a partir de `main`. O papel de plan lê o estado, que contém o segredo de origem, e por isso só é assumível no ambiente protegido. Nenhum papel aceita `pull_request` nem curingas, e o ambiente só admite o branch `main`.

## Por que um papel migrate separado

O acesso ao banco privado para migrações passa por um túnel SSM pela instância. Esse acesso não foi dado ao papel de deploy, porque ele também é assumível a partir de `refs/heads/main`, sem a aprovação do ambiente. Também não foi somado ao papel de apply: ele já é o papel mais amplo e não deve ser o que um job de migração assume. O papel migrate confia apenas em `environment:production`, não tem `SendCommand` nem o documento de shell, e sozinho não tem credencial de banco.

`allow_ci_master_secret_read` decide quem roda migrações:

- `false` (padrão): o pipeline abre o túnel, mas não tem a senha mestre. Migrações, `provision_context` e `provision_tenant` são feitos pelo operador. A senha mestre só é legível por quem tem credenciais de administrador da conta.
- `true`: um job no ambiente `production` lê o segredo e roda as migrações antes do deploy. Em troca, qualquer workflow que os revisores do ambiente aprovarem passa a ter o usuário mestre, que ignora RLS e enxerga todos os tenants. Só ligue com revisores obrigatórios ativos e restrição de branch em `main`.

A URL do dono é montada no runner a partir do segredo e do túnel, e nunca é enviada à instância.

## O que é amplo e por quê

- **Migrate: o destino do túnel não é restringível por IAM.** O documento de encaminhamento aceita qualquer `host` e porta alcançáveis a partir da instância, não só o RDS. Quem assume o papel tem, na prática, o alcance de rede da instância, o que provavelmente inclui o endpoint de metadados dela e, por ele, as credenciais do papel da instância (não verificado em uma instância real). Por isso o papel fica atrás do ambiente protegido.

- **Deploy: escolhe a imagem que roda, e nada além disso na instância.** O papel não tem `AWS-RunShellScript` nem permissão para criar ou alterar documentos. O único comando possível é o documento de deploy, com uma tag validada como SHA completo. Como o mesmo papel publica imagens no ECR, quem o assume ainda pode colocar em execução uma imagem própria, que leria os segredos de runtime; isso é inerente a um papel de deploy. O que foi removido é o shell de root arbitrário. `GetCommandInvocation`, `ListCommandInvocations` e `ListCommands` não aceitam restrição por recurso.
- **Plan lê os parâmetros do projeto, inclusive os SecureString.** O provider consulta cada parâmetro com decifragem ao atualizar o estado. Por isso o papel não é assumível em `pull_request`: só jobs aprovados no ambiente protegido `production` chegam a esses valores.
- **Plan usa `Describe*`/`Get*`/`List*` em `*`** para EC2, CloudFront, ECR, IAM, Route 53, ACM e configuração de buckets, porque essas leituras não aceitam, na prática, restrição por recurso. Não inclui leitura de objetos S3 fora do estado.
- **Apply tem `ec2:*`, `rds:*`, `cloudfront:*`, `route53:*` e `acm:*` em `*`.** Com `rds:*` ele poderia redefinir a senha mestre modificando a instância do banco; isso reforça que o papel equivale a administrador. Os ARNs desses recursos não são previsíveis antes da criação. S3, ECR, SSM e IAM são limitados aos recursos e ao prefixo de nome do projeto.
- **Apply gerencia IAM com o prefixo do projeto, inclusive os próprios papéis.** Ele pode ampliar as próprias permissões; equivale a administrador da conta. A proteção real é o ambiente `production` do GitHub com revisores obrigatórios e a restrição de branch do ambiente.

O primeiro `terraform apply` é feito pelo operador com credenciais próprias, pois é ele que cria estes papéis.

## Entradas

`name_prefix`, `github_subject_prefix`, `github_environment` (`production`), `deploy_branch` (`main`), `frontend_bucket_arn`, `distribution_arn`, `ecr_repository_arn`, `ecr_cache_repository_arn`, `instance_arn`, `frontend_parameter_arn_prefix`, `deploy_parameter_arn_prefix`, `deploy_document_arn`, `database_parameter_arn_prefix`, `parameter_root_arn_prefix`, `master_user_secret_arn`, `allow_ci_master_secret_read` (`false`), `state_bucket_name`, `state_key`.

## Saídas

`deploy_role_arn`, `terraform_plan_role_arn`, `terraform_apply_role_arn`, `migrate_role_arn`.
