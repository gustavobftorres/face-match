# Ambiente production

Raiz Terraform da produção. Compõe `modules/backend`, `modules/database`, `modules/edge` e `modules/ci-roles`. A sequência completa do operador está em `infra/terraform/README.md`.

## Arquivos

- `versions.tf`: versões e backend S3 parcial (`key`, `encrypt`, `use_lockfile`). O bucket e a região chegam por `-backend-config`, então o nome do bucket não fica no repositório.
- `providers.tf`: provider da região escolhida e o alias `us_east_1` para o certificado do CloudFront, ambos com `default_tags`.
- `main.tf`: composição e caminhos SSM (`/<project>/<environment>/backend`, `/frontend`, `/database` e `/deploy`). A chave do estado aparece em `versions.tf` e em `local.state_key`, porque blocos de backend não aceitam expressões; mantenha as duas iguais.
- `variables.tf`, `outputs.tf`.
- `terraform.tfvars.example`, `backend.hcl.example`: modelos. As cópias reais (`terraform.tfvars`, `backend.hcl`) são ignoradas pelo git.
- `.terraform.lock.hcl`: versões travadas dos providers AWS e random para Linux e macOS, versionado.
- `tests/`: testes de plano da composição.

## Entradas principais

| Variável | Padrão | Uso |
|---|---|---|
| `state_bucket_name` | — | Bucket criado pelo bootstrap; define o alcance dos papéis de Terraform. |
| `aws_region` | `us-east-1` | Região da instância, do banco, do ECR e do SSM. |
| `domain_name` | `null` | Domínio opcional. |
| `create_hosted_zone` | `true` | Criar a zona ou usar uma existente. |
| `instance_type` | `t3.small` | Tipo da instância; `t3.medium` é o upgrade. |
| `db_instance_class` | `db.t4g.micro` | Classe do RDS. |
| `db_allocated_storage_gb`, `db_max_allocated_storage_gb` | `20`, `50` | Armazenamento inicial e teto do crescimento automático. |
| `db_name`, `db_master_username` | `facematch`, `facematch_owner` | Banco inicial e usuário mestre (dono das migrações). |
| `db_subnet_ids` | `null` | Subnets do banco; por padrão todas as da VPC do backend. Devem incluir a zona da instância. |
| `db_backup_retention_days`, `db_deletion_protection` | `7`, `true` | Backups e proteção contra exclusão. |
| `origin_secret_versions`, `origin_secret_active_version` | `["1"]`, `"1"` | Rotação do segredo de origem entre o CloudFront e a API. |
| `allow_ci_master_secret_read` | `false` | Permite ao papel migrate ler a senha mestre para rodar migrações no pipeline. |
| `cpu_credits` | `standard` | Modo de créditos de CPU; `unlimited` cobra o excedente. |
| `subnet_id` | `null` | Fixe após o primeiro apply para que trocar `instance_type` não mova a instância de subnet. |
| `github_repository` | `gustavobftorres/face-match` | Tag `Repository` dos recursos. |
| `github_subject_prefix` | obrigatório | Prefixo dos sujeitos OIDC do repositório, lido de `gh api repos/<dono>/<repo>/actions/oidc/customization/sub --jq .sub_claim_prefix` (com os IDs imutáveis quando o GitHub os emite). |
| `github_environment`, `deploy_branch` | `production`, `main` | Restrições de confiança. |
| `google_client_id`, `google_redirect_uri` | `null` | Login Google e OAuth do Drive. |
| `allowed_origins` | `[]` | CORS; vazio porque a origem é a mesma. |
| `secret_parameter_names` | `DATABASE_URL` | Placeholders SecureString. `GOOGLE_CLIENT_SECRET` é acrescentado automaticamente quando `google_client_id` é informado e é rejeitado nesta lista, para o placeholder existir exatamente quando o login Google está ligado. |
| `extra_backend_parameters` | `{}` | Outras variáveis de `app/core/config.py`, por exemplo `DB_POOL_MAX_SIZE` ou `PUBLIC_SEARCH_MAX_DISTANCE`. |

As demais (`project`, `environment`, `root_volume_size_gb`, `swap_size_gb`, `api_origin_port`, `price_class`) estão em `variables.tf`.

## Saídas

`site_url`, `hub_hosts`, `app_base_domain`, `distribution_id`, `distribution_domain_name`, `frontend_bucket_name`, `route53_name_servers`, `ecr_repository_url`, `instance_id`, `instance_public_ip`, `api_origin_domain_name`, `app_directory`, `backend_parameter_path`, `frontend_parameter_path`, `database_parameter_path`, `database_address`, `database_port`, `database_name`, `database_master_username`, `database_master_user_secret_arn`, `migrate_role_arn`, `deploy_parameter_path`, `deploy_document_name`, `backend_secret_parameter_names`, `deploy_role_arn`, `terraform_plan_role_arn`, `terraform_apply_role_arn`.

## Execução

```bash
terraform init -backend-config="bucket=<state_bucket_name>" -backend-config="region=<aws_region>"
terraform plan
terraform apply
```

Ou copie `backend.hcl.example` para `backend.hcl` e use `terraform init -backend-config=backend.hcl`.
