# Bootstrap

Cria o que precisa existir antes de qualquer estado remoto. É aplicado uma vez por conta, à mão, com estado local. O estado local fica na máquina do operador e é ignorado pelo git; guarde-o em local seguro. Se for perdido, reimporte o bucket, suas seis configurações (versionamento, cifragem, bloqueio de acesso público, controle de propriedade, ciclo de vida e política) e o provedor OIDC.

## Recursos

Oito recursos com os padrões: o bucket, seis configurações dele e o provedor OIDC.

- Bucket S3 do estado: versionado, cifrado (SSE-S3), acesso público bloqueado, objetos sempre do dono do bucket (`BucketOwnerEnforced`), TLS obrigatório, versões antigas expiram em 90 dias e `prevent_destroy`.
- Provedor OIDC `token.actions.githubusercontent.com` com audiência `sts.amazonaws.com`. Use `create_github_oidc_provider = false` se a conta já tiver um; o existente é consultado.

## Arquivos

- `versions.tf`: versões e provider com `default_tags`.
- `variables.tf`, `main.tf`, `outputs.tf`.
- `.terraform.lock.hcl`: versões travadas do provider, versionado.

## Entradas

| Variável | Padrão | Uso |
|---|---|---|
| `aws_region` | `us-east-1` | Região do bucket do estado. |
| `project` | `facematch` | Prefixo de nomes e tag. |
| `state_bucket_name` | `<project>-tfstate-<account id>` | Nome explícito do bucket. |
| `create_github_oidc_provider` | `true` | Criar ou consultar o provedor OIDC. |
| `state_noncurrent_version_retention_days` | `90` | Retenção de versões antigas do estado. |

## Saídas

`state_bucket_name`, `state_bucket_region`, `github_oidc_provider_arn` e `backend_init_command` (o `terraform init` pronto para `envs/production`).

## Execução

```bash
terraform init
terraform apply
```
