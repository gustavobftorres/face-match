# Terraform

Requer Terraform `>= 1.11` (atributos write-only dos parâmetros secretos e `use_lockfile` no backend S3) e os providers AWS `~> 6.0` e random `~> 3.6` (segredo de origem). Os arquivos `.tf` seguem a regra do repositório: zero comentários. As explicações ficam nestes READMEs.

## Arquitetura

```
visitante ── HTTPS ──> CloudFront (uma distribuição, uma origem por hostname)
                         ├─ padrão ──> S3 privado (OAC) com o build do Vite
                         │             função viewer-request: caminho sem extensão -> /index.html
                         └─ /api/* ──> EC2 (HTTP na porta de origem, sem cache, Host do visitante preservado)
                                         Docker Compose: API + worker Celery + Beat + Redis
                                         └─> RDS PostgreSQL 16 + pgvector (privado, só o security group da instância)

operador / job no ambiente production ── túnel SSM pela instância ──> RDS (migrações com o usuário mestre)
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
| `modules/database/` | RDS PostgreSQL, subnet group, security group, parameter group e parâmetros de conexão. Contém o roteiro de papéis no RDS, do túnel e da migração de dados. |
| `modules/ci-roles/` | Papéis IAM assumidos pelo GitHub Actions via OIDC (deploy, plan, apply, migrate). |
| `../deploy/` | Fora do Terraform: scripts que publicam o backend e o frontend e abrem o túnel do banco. |
| `envs/production/` | Composição dos módulos, backend S3 parcial e exemplo de variáveis. |

## Sequência do operador

Use credenciais de administrador da conta AWS na máquina do operador. A região padrão é `us-east-1`. Escolha `aws_region` antes do primeiro apply, porque trocar depois recria a instância e o banco. O operador precisa do AWS CLI com o plugin do Session Manager, `jq` e um cliente PostgreSQL 16 (`psql`, `pg_dump`, `pg_restore`).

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
3. Criar o ambiente `production` no GitHub antes do primeiro apply. Os papéis de plan, de apply, de migrate e de deploy confiam no `sub` `<github_subject_prefix>:environment:production` (o prefixo está no passo seguinte); sem o ambiente protegido, qualquer workflow do repositório que declare `environment: production` assumiria esses papéis assim que eles existissem. Exija revisores e restrinja os branches de deploy a `main`:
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
   Antes do apply, grave em `terraform.tfvars` o prefixo dos sujeitos OIDC que o GitHub emite para este repositório. Ele não é mais `repo:<dono>/<repo>` em repositórios com sujeitos imutáveis, e com o prefixo errado nenhum papel é assumível:
   ```bash
   gh api "repos/$REPO/actions/oidc/customization/sub" --jq .sub_claim_prefix
   ```
   O resultado tem a forma `repo:<dono>@<id do dono>/<repo>@<id do repo>` e vai inteiro em `github_subject_prefix`. Os papéis confiam em `<prefixo>:environment:production` e, só o de deploy, também em `<prefixo>:ref:refs/heads/main`. O que está conferido: o prefixo vem da API do próprio repositório, e a documentação do GitHub mostra o formato imutável com o sufixo `:ref:refs/heads/<branch>`. O que é suposição: a documentação não traz um exemplo do sufixo `:environment:<nome>` no formato imutável; ele foi mantido igual ao formato clássico. Para ver o `sub` real, envie este workflow descartável em um branch `oidc-subject-check`, leia a saída e apague o branch (não o deixe em `main`):
   ```yaml
   name: OIDC subject
   on:
     push:
       branches: [oidc-subject-check]
   permissions:
     id-token: write
   jobs:
     subject:
       runs-on: ubuntu-latest
       steps:
         - run: |
             curl -sS -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
               "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=sts.amazonaws.com" |
               python3 -c 'import base64, json, sys; part = json.load(sys.stdin)["value"].split(".")[1]; print(json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))["sub"])'
   ```
   A saída esperada é `<prefixo>:ref:refs/heads/oidc-subject-check`. O sufixo de ambiente só aparece em um job com `environment: production`, que o ambiente só aceita a partir de `main`; se um papel recusar a troca do token depois do apply, o evento `AssumeRoleWithWebIdentity` no CloudTrail mostra o `sub` que o GitHub enviou.
4. Conferir a conta e a zona antes do primeiro apply. Liste as zonas que oferecem a classe do banco e o tipo da instância, escolha uma subnet pública em uma zona presente nas duas listas e fixe-a em `subnet_id` desde o início; o banco é criado na zona dessa subnet:
   ```bash
   aws rds describe-orderable-db-instance-options --engine postgres --engine-version 16 \
     --db-instance-class db.t4g.micro \
     --query 'OrderableDBInstanceOptions[].AvailabilityZones[].Name' --output text
   aws ec2 describe-instance-type-offerings --location-type availability-zone \
     --filters Name=instance-type,Values=t3.small --query 'InstanceTypeOfferings[].Location' --output text
   aws ec2 describe-subnets --filters Name=default-for-az,Values=true \
     --query 'Subnets[].[SubnetId,AvailabilityZone]' --output text
   ```
   Se a primeira consulta vier vazia, repita com uma versão completa (`aws rds describe-db-engine-versions --engine postgres --query 'DBEngineVersions[].EngineVersion'` lista as `16.x`). Pontos de conta, não verificados aqui:
   - Uma conta no plano Free da AWS pode recusar a retenção de backup de 7 dias na criação do RDS. A saída é `db_backup_retention_days = 1` e novo apply, ou migrar a conta para o plano Paid.
   - O plano Free expira em seis meses ou quando os créditos acabam, e os recursos são encerrados. A produção precisa estar no plano Paid antes disso.
   - Contas recém-criadas podem receber do CloudFront o erro de que a conta precisa ser verificada ao criar a distribuição. Abra um caso no suporte da AWS e reaplique depois da liberação; o restante do apply não se perde.
5. Aplicar sem domínio (`domain_name = null`):
   ```bash
   terraform apply
   terraform output
   ```
   O primeiro apply cria o RDS e leva de dez a quinze minutos.
6. (Produção: já executado; o RDS está preparado e migrado. O roteiro fica para recriar o ambiente.) Preparar o banco pelo túnel SSM, logo após o primeiro apply e antes de qualquer outra coisa ser construída sobre ele: se o dono das migrações não puder ter `BYPASSRLS`, a decisão pelo RDS precisa ser revista enquanto o banco ainda está vazio. O usuário mestre fica só na máquina do operador. O roteiro completo, com as verificações de papel exigidas pelo ADR-002, está em `modules/database/README.md`. Em um terminal, abra o túnel:
   ```bash
   aws ssm start-session --target "$(terraform output -raw instance_id)" \
     --document-name AWS-StartPortForwardingSessionToRemoteHost \
     --parameters "{\"host\":[\"$(terraform output -raw database_address)\"],\"portNumber\":[\"5432\"],\"localPortNumber\":[\"15432\"]}"
   ```
   Em outro, no mesmo diretório, monte a URL do dono e execute a verificação que bloqueia tudo o que vem depois:
   ```bash
   export PGPASSWORD=$(aws secretsmanager get-secret-value \
     --secret-id "$(terraform output -raw database_master_user_secret_arn)" \
     --query SecretString --output text | jq -r .password)
   export OWNER_URL="postgresql://$(terraform output -raw database_master_username)@127.0.0.1:15432/$(terraform output -raw database_name)?sslmode=require"
   psql "$OWNER_URL" -v ON_ERROR_STOP=1 <<'SQL'
   ALTER ROLE CURRENT_USER BYPASSRLS;
   DO $$
   BEGIN
     IF NOT (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) THEN
       RAISE EXCEPTION 'o dono das migracoes nao tem BYPASSRLS';
     END IF;
   END $$;
   SQL
   echo "verificacao do dono: $?"
   ```
   Só continue se a última linha mostrar `0`. Qualquer outro valor significa que o `ALTER ROLE` foi recusado ou que o atributo não ficou ativo: pare, não rode as migrações e siga a alternativa do papel dono dedicado em `modules/database/README.md`. Com `0`:
   ```bash
   (cd ../../../../apps/backend && DATABASE_URL="$OWNER_URL" venv/bin/python -m app.db.migrate)
   psql "$OWNER_URL" -v ON_ERROR_STOP=1
   ```
   Dentro do `psql`, para a senha não ficar no histórico do shell:
   ```sql
   CREATE ROLE app_runtime LOGIN PASSWORD '<senha forte>' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
   ```
   E então:
   ```bash
   (cd ../../../../apps/backend && DATABASE_URL="$OWNER_URL" venv/bin/python -m app.db.provision_context app_runtime)
   unset PGPASSWORD OWNER_URL
   ```
7. Gravar os segredos fora do Terraform. Os parâmetros nascem com o valor `CHANGE_ME` e o Terraform nunca mais os lê nem sobrescreve. Em produção `DATABASE_URL` já guarda a URL real de runtime (versão 2 do parâmetro); o comando fica para rotação de senha ou para um ambiente novo. `GOOGLE_CLIENT_SECRET` só existe quando `google_client_id` é informado:
   ```bash
   aws ssm put-parameter --overwrite --type SecureString \
     --name /facematch/production/backend/DATABASE_URL \
     --value 'postgresql://app_runtime:<senha codificada para URL>@<database_address>:5432/<database_name>?sslmode=require'
   aws ssm put-parameter --overwrite --type SecureString \
     --name /facematch/production/backend/GOOGLE_CLIENT_SECRET --value '<segredo>'
   ```
   `DATABASE_URL` é sempre a URL do papel `app_runtime`. A URL do dono das migrações (`DATABASE_ADMIN_URL`, o usuário mestre do RDS) nunca vai para a instância nem para o SSM; os módulos rejeitam esse nome e o papel da instância não tem acesso ao Secrets Manager.
8. Publicar o backend e o frontend com os scripts de `infra/deploy` (detalhes em `infra/deploy/README.md`):
   ```bash
   infra/deploy/deploy-backend.sh
   infra/deploy/deploy-frontend.sh --wait
   ```
   Os dois dependem da distribuição CloudFront: sem ela faltam `HUB_HOSTS`, `APP_BASE_DOMAIN`, `GOOGLE_REDIRECT_URI` e os parâmetros de deploy do frontend, e os scripts param dizendo isso. O deploy do backend também recusa qualquer parâmetro ainda em `CHANGE_ME`; o placeholder de `GOOGLE_CLIENT_SECRET` só é criado quando `google_client_id` é informado, então com o login Google desligado não há nada a gravar, e com ele ligado o segredo precisa ser gravado antes do deploy. Depois faça o smoke test do Hub em `https://<distribution_domain_name>`. Os hosts do Hub vêm do parâmetro `HUB_HOSTS`, gerado pelo Terraform; nada é registrado no banco para eles. Apenas hostnames de clientes são vinculados a tenants, com `python -m app.db.provision_tenant --hostname ...` (`AGENTS.md` seção 3).
9. No cutover, migrar os dados do Neon para o RDS seguindo a seção "Migração de dados" de `modules/database/README.md`. Até lá o piloto do ADR-012 continua sendo a implantação viva.
10. Quando o domínio existir, defina `domain_name` e reaplique em dois passos se a zona for criada aqui, porque o certificado só valida depois que o registrador aponta para os name servers da zona:
   ```bash
   terraform apply -target=module.edge.aws_route53_zone.this
   terraform output route53_name_servers
   terraform apply
   ```
   Configure os name servers no registrador entre os dois comandos. Com uma zona já existente na conta use `create_hosted_zone = false` e um único `terraform apply`. `HUB_HOSTS`, `APP_BASE_DOMAIN`, `GOOGLE_REDIRECT_URI` e os parâmetros de build do frontend mudam junto; reinicie o backend e republique o frontend depois.

## Pipeline

O Terraform é aplicado pela máquina do operador, que é o caminho padrão e o descrito acima. O GitHub Actions cuida do resto: `ci.yml` valida `infra/**` em pull requests (`scripts/ci/infra-checks.sh`) e `deploy.yml` publica a aplicação a cada merge em `main`, depois de ligado. Existe também `terraform.yml`, que planeja e aplica no ambiente `production` com aprovação; ele fica inerte enquanto as variáveis dos papéis não existirem, e não é recomendado de início porque o repositório é público e o plano ficaria público. Pré-requisitos, variáveis, comandos e a ordem entre apply e deploy estão em `infra/deploy/README.md`, seção "Deploy contínuo".

Depois de um apply que mude os arquivos de instância ou os parâmetros `VITE_*`, rode o workflow `Deploy` manualmente, como descrito lá.

## Verificação sem credenciais

`scripts/ci/infra-checks.sh` roda tudo o que está abaixo, mais o shellcheck dos scripts, e é o que o job `Infra` do CI executa. Os comandos individuais:

```bash
terraform fmt -check -recursive infra/terraform
(cd infra/terraform/bootstrap && terraform init -backend=false && terraform validate)
(cd infra/terraform/envs/production && terraform init -backend=false && terraform validate && terraform test)
(cd infra/terraform/modules/edge && terraform init -backend=false && terraform test)
(cd infra/terraform/modules/backend && terraform init -backend=false && terraform test)
(cd infra/terraform/modules/ci-roles && terraform init -backend=false && terraform test)
(cd infra/terraform/modules/database && terraform init -backend=false && terraform test)
```

Os testes usam `command = plan` e não chamam a AWS. A maioria usa `mock_provider`. Os que inspecionam o JSON real das políticas IAM (`modules/ci-roles/tests` e `modules/backend/tests/instance_policy.tftest.hcl`) usam o provider real com credenciais fictícias, validações desligadas e todas as fontes de dados remotas substituídas por `override_data`. Cobrem as variantes com e sem domínio, zona existente, subnet explícita, o banco privado e protegido, os sujeitos de confiança e as permissões dos papéis, e a rejeição da URL do dono.

## Decisões e limites conhecidos

- **HTTP entre CloudFront e a instância.** O CloudFront fala HTTP com o DNS público do Elastic IP na porta de origem. O security group só aceita essa porta vinda da prefix list gerenciada `com.amazonaws.global.cloudfront.origin-facing`. O trecho dentro da rede da AWS não é cifrado; cifrar exigiria um certificado para um nome próprio na instância, o que depende do domínio. O segredo de origem, portanto, trafega em claro nesse trecho.
- **Segredo de origem.** A prefix list admite qualquer distribuição CloudFront, inclusive de terceiros, que poderia chamar a API com um `Host` arbitrário. A distribuição envia `X-Origin-Verify` com um segredo de 48 caracteres gerado pelo Terraform (`random_password`), e o middleware `OriginGate` da API responde `403` a qualquer requisição sem ele, antes do roteamento e da resolução de tenant. A escolha foi o middleware no próprio app em vez de um contêiner de proxy: são cerca de quarenta linhas testadas, sem imagem, configuração ou processo a mais em um host de 2 GB, e o processo que decide o tenant é o mesmo que autentica a origem. O segredo fica em três lugares: no estado do Terraform (bucket cifrado; legível por quem lê o estado, o que inclui os papéis de plan e apply), na configuração da distribuição (legível com `cloudfront:GetDistributionConfig`) e no parâmetro SecureString `backend/ORIGIN_VERIFY_SECRETS`, de onde vai para o `runtime.env` da instância. Nunca entra no repositório. Não é uma credencial de dados: só prova que a requisição veio desta distribuição.
- **Rotação do segredo de origem.** O app aceita uma lista. Para rotacionar sem `403`: (1) `origin_secret_versions = ["1", "2"]`, apply e novo deploy do backend, que passa a aceitar os dois; (2) `origin_secret_active_version = "2"`, apply, e espere a distribuição propagar; (3) `origin_secret_versions = ["2"]`, apply e novo deploy do backend.
- **Esquema visto pela API.** A API recebe HTTP, mas todo visitante chega por HTTPS (`redirect-to-https`). O CloudFront não entrega `X-Forwarded-Proto` à origem: mesmo configurado como cabeçalho de origem, ele é descartado sem erro (observado em produção em 2026-12-25). Por isso o `OriginGate` define o esquema como `https` em toda requisição com o segredo de origem válido, que só a distribuição conhece, e `request.url.scheme` em `app/api/hub.py` e `app/api/tenant_context.py` devolve `https` e os links de clientes saem corretos. O Uvicorn continua com o padrão de confiar em cabeçalhos de proxy apenas de `127.0.0.1`: `X-Forwarded-Proto`, `X-Forwarded-For` e `X-Forwarded-Host` nunca são usados, e sem `ORIGIN_VERIFY_SECRETS` (desenvolvimento local) nada muda.
- **Deploy por documento fixo.** O papel de deploy não tem `AWS-RunShellScript`. Ele só pode executar o documento `<prefixo>-deploy-backend`, cujo único parâmetro é a tag da imagem, validada como SHA completo. O Compose e o script de rollout viajam dentro do documento, então mudá-los exige `terraform apply`. Quem assume o papel de deploy ainda escolhe qual imagem roda, e uma imagem maliciosa leria os segredos de runtime; o que deixa de existir é o shell de root direto e o acesso ao papel IAM da instância (IMDSv2 com um salto não alcança contêineres).
- **Prefix list e cota.** A prefix list do CloudFront conta como dezenas de regras na cota de regras por security group. Há só uma regra de entrada, então cabe na cota padrão.
- **VPC padrão.** Sem `subnet_id`, a instância usa a VPC padrão e a primeira subnet pública padrão em uma zona que oferece o tipo escolhido. Sem NAT gateway. Com `subnet_id`, as consultas à VPC padrão são dispensadas e o security group nasce na VPC dessa subnet, que precisa ser pública e ter nomes DNS habilitados. Depois do primeiro apply, fixe `subnet_id` com a subnet em uso: mudar `instance_type` pode alterar a subnet escolhida e substituir a instância.
- **Sem SSH.** Não há par de chaves nem porta 22. O acesso é pelo SSM Session Manager. IMDSv2 é obrigatório com limite de um salto, portanto contêineres não alcançam as credenciais da instância.
- **AMI e user data.** A AMI vem do parâmetro público do Amazon Linux 2023. Mudanças de AMI ou de `user_data` são ignoradas após a criação para não substituir a instância que guarda mídia local. Para aplicar um novo `user_data`, use `terraform apply -replace=module.backend.aws_instance.backend` depois de salvar `/opt/facematch/data`.
- **Mídia local.** `STORAGE_BACKEND=local` grava uploads diretos (ADR-013) no volume raiz da instância, em `/opt/facematch/data/media`. Não há backup automático nem bucket de mídia. O volume é apagado com a instância.
- **Banco no RDS.** Instância única `db.t4g.micro`, single-AZ, criada na zona da subnet da instância EC2 (a zona vem da subnet, conhecida no plano, e mudanças posteriores são ignoradas, então substituir a instância EC2 com `-replace` nunca planeja a substituição do banco), sem endereço público e acessível apenas pelo security group do backend. Uma falha da zona ou da instância do banco derruba o serviço até a recuperação; os backups automáticos de sete dias e o snapshot final cobrem perda de dados, não disponibilidade. `deletion_protection` impede o `terraform destroy` até ser desligado em um apply anterior. As subnets padrão são públicas, mas o banco não recebe IP público. Com 1 GB de memória o banco aceita poucas dezenas de conexões: mantenha `DB_POOL_MAX_SIZE` baixo (por exemplo `4` por processo em `extra_backend_parameters`).
- **Senha mestre.** `manage_master_user_password = true`: o RDS gera a senha, guarda no Secrets Manager e a rotaciona a cada sete dias. A alternativa sem custo, `password_wo`, também fica fora do estado, mas exigiria gerar, guardar e rotacionar a senha à mão e passá-la ao Terraform a cada troca. Os cerca de US$ 0,40 por mês compram rotação automática e um único lugar auditável (CloudTrail) de leitura. Como a senha muda, a URL do dono é sempre montada na hora a partir do segredo e nunca guardada.
- **Migrações pelo pipeline.** O papel `github-migrate` só é assumível no ambiente `production` e abre o túnel, mas por padrão não lê o segredo mestre (`allow_ci_master_secret_read = false`), então as migrações são feitas pelo operador. Ligar a variável permite que um job aprovado rode migrações e, em troca, coloca o usuário mestre ao alcance de qualquer workflow aprovado nesse ambiente. Detalhes em `modules/ci-roles/README.md`.
- **Segredos e estado.** Os placeholders usam `value_wo`, então o valor nunca entra no estado. O papel de plan ainda consegue ler os parâmetros do projeto, porque o provider consulta cada parâmetro ao atualizar o estado; por isso ele só é assumível no ambiente protegido `production`, nunca de pull requests nem de um push em `main` sem aprovação.
- **Parâmetros String não aceitam valor vazio.** `GOOGLE_CLIENT_ID` só é criado quando a variável `google_client_id` é informada.
- **URI de redirecionamento do Google.** Há um único `GOOGLE_REDIRECT_URI`, derivado da origem do Hub. Sobrescreva com `google_redirect_uri` se o fluxo de Drive precisar de outro host.
- **Cache do `index.html`.** O comportamento padrão usa `CachingOptimized`. O deploy precisa enviar `index.html` com `Cache-Control: no-cache` e criar uma invalidação.

## Custo mensal aproximado

Cerca de US$ 36 a 37 por mês em `us-east-1` com preços sob demanda:

| Item | US$/mês |
|---|---|
| EC2 `t3.small` (2 vCPU, 2 GB) com `cpu_credits = "standard"` | ~15,2 |
| EBS gp3 de 30 GB | ~2,4 |
| IPv4 público do Elastic IP | ~3,7 |
| RDS `db.t4g.micro` single-AZ | ~11,7 |
| Armazenamento RDS gp3 de 20 GB | ~2,3 |
| Backups automáticos do RDS | 0 até o tamanho do banco |
| Segredo da senha mestre no Secrets Manager | 0,4 |
| Zona Route 53 (só com domínio) | 0,5 |
| CloudFront, S3, ECR, SSM | centavos no volume inicial; a transferência de fotos pelo CloudFront cresce com o uso |
| **Total** | **~35,7 sem domínio, ~36,2 com domínio** |

O registro do domínio é cobrado à parte. O armazenamento do RDS cresce sozinho até 50 GB (~US$ 5,8 no teto). Performance Insights, monitoramento avançado e exportação de logs ficam desligados para não gerar custo.

A `t3.small` tem 2 GB de memória para API, worker, Beat e Redis, por isso o swap padrão é de 4 GB (mínimo aceito: 2 GB). Se a indexação ficar lenta ou o swap for usado de forma contínua, o caminho de upgrade é `instance_type = "t3.medium"` (4 GB, cerca de US$ 15 a mais por mês): o Terraform para a instância, troca o tipo e a religa, com alguns minutos de indisponibilidade e o mesmo Elastic IP, volume e dados. Fixe `subnet_id` antes, para que a troca de tipo não mude a subnet e substitua a instância. O swap já criado não muda com a variável; ajuste-o à mão na instância se precisar.

`cpu_credits` vale `standard` por padrão: ao esgotar os créditos acumulados, a `t3.small` (como a `t3.medium`) é limitada à linha de base de 20% por vCPU em vez de gerar cobrança. Com `unlimited` a instância mantém o desempenho, e uma indexação sustentada em 100% das duas vCPUs pode somar até cerca de US$ 72 por mês em créditos excedentes (US$ 0,05 por vCPU-hora). Use `unlimited` de forma consciente, por exemplo durante uma importação grande.
