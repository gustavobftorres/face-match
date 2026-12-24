# Módulo ci-roles

Papéis IAM assumidos pelo GitHub Actions com OIDC, sem chaves de longa duração. O provedor OIDC é criado em `bootstrap/` e consultado aqui pela URL. Toda confiança exige audiência `sts.amazonaws.com` e um `sub` exato do repositório configurado.

## Arquivos

`main.tf` (confiança, papéis e políticas), `variables.tf`, `outputs.tf`, `versions.tf`, `tests/`.

## Papéis

| Papel | Quem assume (`sub`) | Permissões |
|---|---|---|
| `<prefixo>-github-deploy` | `ref:refs/heads/main` ou `environment:production` | Sincronizar o bucket do frontend; criar e consultar invalidações nesta distribuição; push neste repositório ECR; `ssm:SendCommand` com `AWS-RunShellScript` nesta instância e leitura do resultado; leitura dos parâmetros de build do frontend. |
| `<prefixo>-github-terraform-plan` | `ref:refs/heads/main` ou `environment:production` | Leitura do estado, escrita só do arquivo de lock, e ações de leitura dos serviços usados. |
| `<prefixo>-github-terraform-apply` | somente `environment:production` | Escrita do estado e gestão dos recursos do projeto. |

Um job que declara `environment: production` recebe o `sub` do ambiente, não o do branch; por isso os papéis de deploy e de plan aceitam os dois. Nenhum papel aceita `pull_request`, e o ambiente só admite o branch `main`; por isso o plan roda apenas a partir de `main` (push ou `workflow_dispatch`). Um plan em pull request exigiria outro ambiente e um papel sem leitura dos parâmetros SecureString. O ambiente deve existir e estar protegido antes de estes papéis serem criados (passo 3 de `infra/terraform/README.md`).

## O que é amplo e por quê

- **Deploy: `AWS-RunShellScript` é root na instância.** Quem assume o papel executa qualquer comando nela e, portanto, alcança os segredos do backend. Restringe-se ao recurso (uma instância, um documento). `GetCommandInvocation`, `ListCommandInvocations` e `ListCommands` não aceitam restrição por recurso. Um documento SSM próprio com script fixo reduziria isso e fica para a tarefa de deploy.
- **Plan lê os parâmetros do projeto, inclusive os SecureString.** O provider consulta cada parâmetro com decifragem ao atualizar o estado. Por isso o papel não é assumível em `pull_request`: só workflows em `main` ou no ambiente protegido `production` chegam a esses valores.
- **Plan usa `Describe*`/`Get*`/`List*` em `*`** para EC2, CloudFront, ECR, IAM, Route 53, ACM e configuração de buckets, porque essas leituras não aceitam, na prática, restrição por recurso. Não inclui leitura de objetos S3 fora do estado.
- **Apply tem `ec2:*`, `cloudfront:*`, `route53:*` e `acm:*` em `*`.** Os ARNs desses recursos não são previsíveis antes da criação. S3, ECR, SSM e IAM são limitados aos recursos e ao prefixo de nome do projeto.
- **Apply gerencia IAM com o prefixo do projeto, inclusive os próprios papéis.** Ele pode ampliar as próprias permissões; equivale a administrador da conta. A proteção real é o ambiente `production` do GitHub com revisores obrigatórios e a restrição de branch do ambiente.

O primeiro `terraform apply` é feito pelo operador com credenciais próprias, pois é ele que cria estes papéis.

## Entradas

`name_prefix`, `github_repository` (`dono/nome`), `github_environment` (`production`), `deploy_branch` (`main`), `frontend_bucket_arn`, `distribution_arn`, `ecr_repository_arn`, `instance_arn`, `frontend_parameter_arn_prefix`, `parameter_root_arn_prefix`, `state_bucket_name`, `state_key`.

## Saídas

`deploy_role_arn`, `terraform_plan_role_arn`, `terraform_apply_role_arn`.
