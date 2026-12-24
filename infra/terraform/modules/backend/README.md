# Módulo backend

Instância única que vai rodar API, worker Celery, Beat e Redis em Docker Compose, mais o registro de imagens e a configuração no SSM. O arquivo Compose e os scripts de deploy são de uma tarefa posterior; aqui o `user_data` só prepara a máquina.

## Arquivos

- `network.tf`: sem `subnet_id`, consulta a VPC padrão e escolhe a primeira subnet padrão em uma zona que oferece o tipo de instância; com `subnet_id`, dispensa essas consultas e obtém a VPC da própria subnet. A zona da subnet escolhida é lida por `data.aws_subnet.instance`. Security group (com `name_prefix`, criado antes de o anterior ser destruído) na VPC resultante, com entrada apenas na porta de origem a partir da prefix list do CloudFront e saída aberta.
- `instance.tf`: instância Amazon Linux 2023 x86_64, raiz gp3 cifrada, IMDSv2 obrigatório, modo de créditos de CPU, Elastic IP e associação.
- `user_data.sh.tftpl`: instala Docker e o helper de credenciais do ECR, baixa o plugin Compose fixado por versão e confere o SHA-256 publicado, limita os logs do Docker, cria o swap e os diretórios `/opt/facematch` e `/opt/facematch/data/{thumbnails,media}` (dono `1000:1000`, o usuário da imagem).
- `iam.tf`: papel e perfil da instância com `AmazonSSMManagedInstanceCore`, pull do repositório ECR e leitura do próprio caminho de parâmetros. O papel não tem nenhuma permissão de Secrets Manager nem de RDS: a senha mestre do banco fica fora do alcance da instância. O ARN do repositório é montado a partir do nome para que a política seja conhecida já no plano. A política gerenciada `AmazonSSMManagedInstanceCore` já concede `ssm:GetParameter` e `ssm:GetParameters` em qualquer parâmetro da conta na região; a política própria acrescenta apenas `GetParametersByPath` no caminho do backend e não isola a instância de outros parâmetros. Não guarde na mesma conta e região parâmetros que a instância não possa ler, em especial `DATABASE_ADMIN_URL`.
- `ecr.tf`: repositório das imagens, com tags imutáveis, scan no push e ciclo de vida que mantém as últimas imagens; e o repositório `<prefixo>-backend-cache`, com tags mutáveis, só para o cache de camadas do build de produção. Manifestos de cache substituídos expiram em um dia. A instância só lê o primeiro.
- `parameters.tf`: parâmetros String gerenciados, placeholders SecureString, os segredos de origem (`random_password`) com o parâmetro `ORIGIN_VERIFY_SECRETS` e as coordenadas de deploy (`deploy/INSTANCE_ID`, `deploy/ECR_REPOSITORY_URL`, `deploy/ECR_CACHE_REPOSITORY_URL`, `deploy/DOCUMENT_NAME`).
- `deploy.tf`: documento SSM `<prefixo>-deploy-backend`. Aceita só `ImageTag` (`^[0-9a-f]{40}$`), regrava em `/opt/facematch` o Compose, o script e o `stack.env`, um comando por linha para que qualquer falha interrompa o documento, e executa o script com a tag.
- `instance/`: `compose.yaml` e `remote-deploy.sh`, os arquivos embutidos no documento.
- `variables.tf`, `outputs.tf`, `versions.tf`, `tests/`.

## Parâmetros SSM

Todos ficam em `<parameter_path>/<NOME>`, com o nome da variável de ambiente lida por `app/core/config.py`.

| Tipo | Nomes | Origem |
|---|---|---|
| String, gerenciado | `HUB_HOSTS`, `ALLOWED_ORIGINS` (listas JSON), `APP_BASE_DOMAIN`, `SESSION_COOKIE_SECURE=true`, `GOOGLE_REDIRECT_URI`, `THUMBNAIL_CACHE_DIR`, `LOCAL_STORAGE_DIR`, `STORAGE_BACKEND=local`, `GOOGLE_CLIENT_ID` (opcional) e `extra_parameters` | Variáveis e saídas do Terraform. |
| SecureString, gerado | `ORIGIN_VERIFY_SECRETS` (lista JSON; o segredo ativo primeiro) | `random_password`; o valor fica no estado. Aceito pelo `OriginGate` da API. |
| SecureString, placeholder | `DATABASE_URL` por padrão (`secret_parameter_names`); o ambiente acrescenta `GOOGLE_CLIENT_SECRET` quando `google_client_id` é informado | Criados com `CHANGE_ME` via `value_wo`; o valor real é gravado com `aws ssm put-parameter --overwrite` e nunca entra no estado. |

`THUMBNAIL_CACHE_DIR` e `LOCAL_STORAGE_DIR` apontam para `/data/...` dentro do contêiner; o Compose deve montar `/opt/facematch/data` em `/data`. `REDIS_URL` e `PORT` pertencem ao Compose e são rejeitados como parâmetro. O script de rollout recusa o deploy enquanto algum valor for `CHANGE_ME`. `DATABASE_ADMIN_URL` é rejeitado como segredo e `DATABASE_URL`/`DATABASE_ADMIN_URL` são rejeitados como parâmetro comum.

Semântica do `value_wo`, conforme o código do provider: o valor só é enviado na criação e quando `value_wo_version` muda. Mudanças apenas de tags (inclusive `default_tags`) não tocam o valor. Qualquer outra alteração em um parâmetro secreto (descrição, chave KMS, tier) faz o provider chamar `PutParameter` sem valor, o que falha, a menos que `value_wo_version` seja incrementado junto; nesse caso o placeholder `CHANGE_ME` sobrescreve o segredo real, que precisa ser regravado com `aws ssm put-parameter --overwrite` logo depois. O mesmo vale para mudar `secret_placeholder_value` sem incrementar a versão: nada é regravado.

## Entradas

| Variável | Padrão | Uso |
|---|---|---|
| `name_prefix` | — | Prefixo de nomes. |
| `parameter_path` | — | Caminho SSM do backend. |
| `instance_type` | `t3.small` | Tipo da instância. `t3.medium` é o upgrade, aplicado com parada e religamento. |
| `cpu_credits` | `standard` | `standard` limita a CPU quando os créditos acabam; `unlimited` cobra o excedente. Só para tipos burstable (T). |
| `root_volume_size_gb` | `30` | Volume raiz gp3. |
| `swap_size_gb` | `4` | Arquivo de swap, mínimo 2. Dimensionado para os 2 GB da `t3.small`; só vale na criação da instância. |
| `subnet_id` | `null` | Subnet pública explícita, em qualquer VPC com nomes DNS habilitados; por padrão a primeira subnet padrão compatível. |
| `api_origin_port` | `8000` | Porta exposta ao CloudFront. |
| `app_directory` | `/opt/facematch` | Diretório do Compose na instância. |
| `container_data_directory` | `/data` | Raiz dos dados dentro do contêiner. |
| `docker_compose_version` | `v5.8.1` | Versão do plugin Compose. |
| `ecr_images_to_keep` | `10` | Imagens mantidas no ECR. |
| `hub_hosts`, `app_base_domain`, `google_redirect_uri` | — | Vêm do módulo `edge`. |
| `allowed_origins` | `[]` | Mesma origem, CORS vazio. |
| `google_client_id` | `null` | Cria `GOOGLE_CLIENT_ID` quando informado. |
| `secret_parameter_names`, `secret_placeholder_value`, `extra_parameters` | ver `variables.tf` | Segredos e parâmetros adicionais. |
| `deploy_parameter_path` | — | Caminho SSM das coordenadas de deploy. |
| `origin_secret_versions`, `origin_secret_active_version` | `["1"]`, `"1"` | Versões do segredo de origem aceitas pela API e a que o CloudFront envia. Rotação em `infra/terraform/README.md`. |
| `health_timeout_seconds` | `300` | Espera pelos healthchecks em cada subida. |
| `api_memory_limit`, `api_memory_swap_limit`, `worker_memory_limit`, `worker_memory_swap_limit` | `768m`, `1536m`, `1024m`, `3072m` | Limites do Compose para um host de 2 GB com swap. |

## Saídas

`instance_id`, `instance_arn`, `instance_role_arn`, `security_group_id`, `vpc_id`, `availability_zone` (os três consumidos pelo módulo `database`; a zona vem de `data.aws_subnet` da subnet escolhida, conhecida no plano, e não do recurso da instância), `public_ip`, `origin_domain_name`, `api_origin_port`, `ecr_repository_url`, `ecr_repository_arn`, `ecr_cache_repository_arn`, `secret_parameter_names`, `deploy_document_name`, `deploy_document_arn`, `deploy_parameter_path`, `origin_verify_secret` (sensível), `parameter_path`, `parameter_arn_prefix`, `app_directory`, `host_data_directory`.

## Operação

```bash
aws ssm start-session --target <instance_id>
sudo tail -n 50 /var/log/cloud-init-output.log
```

`ami` e `user_data` são ignorados após a criação. Uma nova versão do `user_data` só vale para uma instância nova (`terraform apply -replace=module.backend.aws_instance.backend`), que perde o volume raiz.

Sem `subnet_id`, a subnet depende das zonas que oferecem `instance_type`. Trocar o tipo pode mudar a subnet escolhida, e mudar de subnet substitui a instância. Depois do primeiro apply, fixe `subnet_id` com a subnet em uso (`aws ec2 describe-instances --instance-ids <instance_id> --query 'Reservations[].Instances[].SubnetId'`).
