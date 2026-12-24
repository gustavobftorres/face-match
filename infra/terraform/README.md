# Terraform

Requer Terraform `>= 1.11` (atributos write-only dos parâmetros secretos e `use_lockfile` no backend S3) e o provider AWS `~> 6.0`. Os arquivos `.tf` seguem a regra do repositório: zero comentários. As explicações ficam nestes READMEs.

## Arquitetura

```
visitante ── HTTPS ──> CloudFront (uma distribuição, uma origem por hostname)
                         ├─ padrão ──> S3 privado (OAC) com o build do Vite
                         │             função viewer-request: caminho sem extensão -> /index.html
                         └─ /api/* ──> EC2 (HTTP na porta de origem, sem cache, Host do visitante preservado)
                                         Docker Compose: API + worker Celery + Beat + Redis
                                         └─> Neon (PostgreSQL + pgvector, externo)
```

- O frontend e a API compartilham a mesma origem em cada hostname. Os cookies `__Host-` e a checagem estrita de `Origin` continuam válidos (ADR-004) e a lista CORS fica vazia.
- A política de origem gerenciada `AllViewer` repassa o `Host` do visitante, cookies e query strings. O backend resolve o tenant pelo `Host` exato (ADR-001).
- O fallback da SPA é uma CloudFront Function só no comportamento padrão. Não há `custom_error_response`, então um `404` da API chega intacto ao cliente.
- O domínio é opcional. Sem `domain_name`, a distribuição usa o certificado `*.cloudfront.net` e o Hub responde no domínio da distribuição.

## Diretórios

| Diretório | Responsabilidade |
|---|---|
| `bootstrap/` | Bucket S3 do estado e provedor OIDC do GitHub. Estado local, aplicado uma vez à mão. |
| `modules/edge/` | Bucket do frontend, CloudFront, função da SPA, Route 53 e ACM opcionais, parâmetros de build do frontend. |
| `modules/backend/` | EC2, perfil IAM, security group, Elastic IP, ECR e parâmetros SSM do backend. |
| `modules/ci-roles/` | Papéis IAM assumidos pelo GitHub Actions via OIDC (deploy, plan, apply). |
| `envs/production/` | Composição dos módulos, backend S3 parcial e exemplo de variáveis. |

## Sequência do operador

Use credenciais de administrador da conta AWS na máquina do operador. A região padrão é `us-east-1`. Alinhe `aws_region` com a região do Neon antes do primeiro apply, porque trocar depois recria a instância.

1. Bootstrap, uma vez por conta:
   ```bash
   cd infra/terraform/bootstrap
   terraform init
   terraform apply
   terraform output state_bucket_name
   ```
2. Inicializar o ambiente com o bucket criado (o nome não fica no repositório):
   ```bash
   cd ../envs/production
   cp terraform.tfvars.example terraform.tfvars
   terraform init -backend-config="bucket=<state_bucket_name>" -backend-config="region=<aws_region>"
   ```
   Preencha `state_bucket_name` em `terraform.tfvars` com o mesmo valor. `terraform.tfvars` e `backend.hcl` são ignorados pelo git.
3. Criar o ambiente `production` no GitHub antes do primeiro apply. Os papéis de apply e de deploy confiam no `sub` `repo:<dono>/<repo>:environment:production`; sem o ambiente protegido, qualquer workflow do repositório que declare `environment: production` assumiria esses papéis assim que eles existissem. Exija revisores e restrinja os branches de deploy a `main`:
   ```bash
   REPO=<dono>/<repo>
   REVIEWER_ID=$(gh api user --jq .id)
   gh api --method PUT "repos/$REPO/environments/production" --input - <<JSON
   {
     "reviewers": [{ "type": "User", "id": $REVIEWER_ID }],
     "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true }
   }
   JSON
   gh api --method POST "repos/$REPO/environments/production/deployment-branch-policies" \
     -f name=main -f type=branch
   gh api "repos/$REPO/environments/production" --jq '.protection_rules[].type'
   ```
   Pela interface: Settings → Environments → New environment → `production` → Required reviewers → Deployment branches and tags → Selected branches and tags → `main`. A última chamada deve listar `required_reviewers` e `branch_policy`. Revisores obrigatórios exigem repositório público ou um plano do GitHub que ofereça o recurso em repositórios privados; se a chamada recusar `reviewers`, não aplique os papéis de CI antes de resolver isso.
4. Aplicar sem domínio (`domain_name = null`):
   ```bash
   terraform apply
   terraform output
   ```
5. Gravar os segredos fora do Terraform. Os parâmetros nascem com o valor `CHANGE_ME` e o Terraform nunca mais os lê nem sobrescreve:
   ```bash
   aws ssm put-parameter --overwrite --type SecureString \
     --name /facematch/production/backend/DATABASE_URL --value '<url do papel app_runtime>'
   aws ssm put-parameter --overwrite --type SecureString \
     --name /facematch/production/backend/GOOGLE_CLIENT_SECRET --value '<segredo>'
   ```
   `DATABASE_URL` é sempre a URL do papel `app_runtime`. A URL do dono das migrações (`DATABASE_ADMIN_URL`) nunca vai para a instância nem para o SSM; os módulos rejeitam esse nome.
6. Publicar o frontend e a imagem (tarefas posteriores) e fazer o smoke test do Hub em `https://<distribution_domain_name>`. Os hosts do Hub vêm do parâmetro `HUB_HOSTS`, gerado pelo Terraform; nada é registrado no banco para eles. Apenas hostnames de clientes são vinculados a tenants, com `python -m app.db.provision_tenant --hostname ...` (`AGENTS.md` seção 3).
7. Quando o domínio existir, defina `domain_name` e reaplique em dois passos se a zona for criada aqui, porque o certificado só valida depois que o registrador aponta para os name servers da zona:
   ```bash
   terraform apply -target=module.edge.aws_route53_zone.this
   terraform output route53_name_servers
   terraform apply
   ```
   Configure os name servers no registrador entre os dois comandos. Com uma zona já existente na conta use `create_hosted_zone = false` e um único `terraform apply`. `HUB_HOSTS`, `APP_BASE_DOMAIN`, `GOOGLE_REDIRECT_URI` e os parâmetros de build do frontend mudam junto; reinicie o backend e republique o frontend depois.

## Verificação sem credenciais

```bash
terraform fmt -check -recursive infra/terraform
(cd infra/terraform/bootstrap && terraform init -backend=false && terraform validate)
(cd infra/terraform/envs/production && terraform init -backend=false && terraform validate && terraform test)
(cd infra/terraform/modules/edge && terraform init -backend=false && terraform test)
(cd infra/terraform/modules/backend && terraform init -backend=false && terraform test)
(cd infra/terraform/modules/ci-roles && terraform init -backend=false && terraform test)
```

Os testes usam `mock_provider` e `command = plan`. Não chamam a AWS. Cobrem as variantes com e sem domínio, zona existente, subnet explícita, os sujeitos de confiança dos papéis e a rejeição da URL do dono.

## Decisões e limites conhecidos

- **HTTP entre CloudFront e a instância.** O CloudFront fala HTTP com o DNS público do Elastic IP na porta de origem. O security group só aceita essa porta vinda da prefix list gerenciada `com.amazonaws.global.cloudfront.origin-facing`. O trecho dentro da rede da AWS não é cifrado e qualquer distribuição CloudFront, inclusive de terceiros, alcança a porta. Cifrar exigiria um certificado para um nome próprio na instância, o que depende do domínio. Um cabeçalho secreto de origem verificado na instância fecharia o acesso de outras distribuições e fica como evolução.
- **Esquema visto pela API.** A API recebe HTTP, mas todo visitante chega por HTTPS (`redirect-to-https`). A origem da API recebe o cabeçalho fixo `X-Forwarded-Proto: https`, e o CloudFront sobrescreve qualquer valor enviado pelo visitante. `request.url.scheme` em `app/api/hub.py` e `app/api/tenant_context.py` só passa a devolver `https` quando o processo confiar nesse cabeçalho; a tarefa do Compose habilita isso no Uvicorn. Como outras distribuições alcançam a porta, o cabeçalho informa o protocolo e não autentica a origem.
- **Prefix list e cota.** A prefix list do CloudFront conta como dezenas de regras na cota de regras por security group. Há só uma regra de entrada, então cabe na cota padrão.
- **VPC padrão.** Sem `subnet_id`, a instância usa a VPC padrão e a primeira subnet pública padrão em uma zona que oferece o tipo escolhido. Sem NAT gateway. Com `subnet_id`, as consultas à VPC padrão são dispensadas e o security group nasce na VPC dessa subnet, que precisa ser pública e ter nomes DNS habilitados. Depois do primeiro apply, fixe `subnet_id` com a subnet em uso: mudar `instance_type` pode alterar a subnet escolhida e substituir a instância.
- **Sem SSH.** Não há par de chaves nem porta 22. O acesso é pelo SSM Session Manager. IMDSv2 é obrigatório com limite de um salto, portanto contêineres não alcançam as credenciais da instância.
- **AMI e user data.** A AMI vem do parâmetro público do Amazon Linux 2023. Mudanças de AMI ou de `user_data` são ignoradas após a criação para não substituir a instância que guarda mídia local. Para aplicar um novo `user_data`, use `terraform apply -replace=module.backend.aws_instance.backend` depois de salvar `/opt/facematch/data`.
- **Mídia local.** `STORAGE_BACKEND=local` grava uploads diretos (ADR-013) no volume raiz da instância, em `/opt/facematch/data/media`. Não há backup automático nem bucket de mídia. O volume é apagado com a instância.
- **Segredos e estado.** Os placeholders usam `value_wo`, então o valor nunca entra no estado. O papel de plan ainda consegue ler os parâmetros do projeto, porque o provider consulta cada parâmetro ao atualizar o estado; por isso ele só é assumível a partir de `main` e do ambiente `production`, nunca de pull requests.
- **Parâmetros String não aceitam valor vazio.** `GOOGLE_CLIENT_ID` só é criado quando a variável `google_client_id` é informada.
- **URI de redirecionamento do Google.** Há um único `GOOGLE_REDIRECT_URI`, derivado da origem do Hub. Sobrescreva com `google_redirect_uri` se o fluxo de Drive precisar de outro host.
- **Cache do `index.html`.** O comportamento padrão usa `CachingOptimized`. O deploy precisa enviar `index.html` com `Cache-Control: no-cache` e criar uma invalidação.

## Custo mensal aproximado

Cerca de US$ 37 por mês em `us-east-1` com preços sob demanda:

| Item | US$/mês |
|---|---|
| EC2 `t3.medium` com `cpu_credits = "standard"` | ~30,4 |
| EBS gp3 de 30 GB | ~2,4 |
| IPv4 público do Elastic IP | ~3,7 |
| Zona Route 53 (só com domínio) | 0,5 |
| CloudFront, S3, ECR, SSM | centavos no volume inicial; a transferência de fotos pelo CloudFront cresce com o uso |

O domínio e o Neon são cobrados à parte.

`cpu_credits` vale `standard` por padrão: ao esgotar os créditos acumulados, a `t3.medium` é limitada à linha de base de 20% por vCPU em vez de gerar cobrança. Com `unlimited` a instância mantém o desempenho, e uma indexação sustentada em 100% das duas vCPUs pode somar até cerca de US$ 72 por mês em créditos excedentes (US$ 0,05 por vCPU-hora). Use `unlimited` de forma consciente, por exemplo durante uma importação grande.
