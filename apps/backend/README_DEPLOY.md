# Piloto da Siqui no Cloud Run

Este piloto (ADR-012) é a implantação viva até o cutover. O caminho novo, na AWS (ADR-015), está na seção "Implantação na AWS" ao final deste arquivo.

O serviço web entrega o site compilado, a busca por selfie e os downloads pela mesma origem HTTPS. A máquina do operador processa as importações com Redis, um worker e um Beat. O PostgreSQL com pgvector guarda a galeria publicada e o trabalho pendente. A API consulta o banco e o Drive mesmo com o worker desligado.

## Preparar a imagem

Na raiz, use Node 22 e Docker com Buildx. Defina PROJECT_ID, REGION, AR_REPO (repositório Docker no Artifact Registry) e RELEASE (identificador único da versão testada). Construa a partir da mesma revisão usada pelo worker. Configure o Docker para o registro antes do push.

```bash
(cd apps/frontend && npm ci && VITE_STANDALONE_CLIENT=true npm run build)
IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/$AR_REPO/siqui:$RELEASE"
docker buildx build --platform linux/amd64 --target cloud-run \
  --build-context web_dist=apps/frontend/dist --load -t "$IMAGE" apps/backend
gcloud auth configure-docker "$REGION-docker.pkg.dev"
docker push "$IMAGE"
```

O contexto adicional deve apontar exclusivamente ao dist recém-compilado. O frontend usa caminhos relativos para a API. Deixe VITE_API_URL vazio. O modo de cliente isolado direciona a marca Euaki ao início da Siqui durante o piloto.

## Preparar banco e serviços

Use o projeto GCP escolhido com faturamento, Cloud Run, Artifact Registry e Secret Manager habilitados. Prepare o repositório Docker regional. Guarde a URL TLS do banco com o papel app_runtime em uma versão do Secret Manager. Defina RUNTIME_SA com o e-mail da conta de execução e DB_SECRET_VERSION com nome e versão numérica do segredo (por exemplo, facematch-runtime-db:1). Conceda a essa conta Secret Accessor sobre esse segredo. [Segredos no Cloud Run](https://docs.cloud.google.com/run/docs/configuring/services/secrets) Aplique migrações e grants com a credencial de operador fora do serviço, conforme a seção 3 de AGENTS.md. Confirme que o álbum autorizado da Siqui está publicado no banco escolhido.

## Criar o serviço e associar o endereço

Os parâmetros abaixo são iniciais para o piloto. Duas instâncias com até duas requisições simultâneas cada limitam o uso durante o ensaio. Ajuste com as medições de memória, latência e downloads. A franquia e o custo de tráfego dependem da região. O volume de miniaturas tem limite de 256 MiB e volta vazio quando a instância é substituída. [Contrato do contêiner](https://docs.cloud.google.com/run/docs/container-contract) · [Volumes em memória](https://docs.cloud.google.com/run/docs/configuring/services/in-memory-volume-mounts)

```bash
gcloud run deploy siqui --project "$PROJECT_ID" --region "$REGION" \
  --image "$IMAGE" --service-account "$RUNTIME_SA" --allow-unauthenticated \
  --port 8080 --cpu 1 --memory 2Gi --min-instances 0 --max-instances 2 --concurrency 2 \
  --add-volume mount-path=/mnt/thumbnails,type=in-memory,size-limit=256Mi \
  --set-secrets "DATABASE_URL=$DB_SECRET_VERSION" \
  --set-env-vars 'SESSION_COOKIE_SECURE=true,HUB_HOSTS=[],ALLOWED_ORIGINS=[],DB_POOL_MAX_SIZE=4,PREWARM_THUMBNAILS_ON_SEARCH=false,PUBLIC_SEARCH_PRIMARY_DISTANCE=0.50,PUBLIC_SEARCH_MAX_DISTANCE=0.55,THUMBNAIL_CACHE_DIR=/mnt/thumbnails'
SERVICE_URL=$(gcloud run services describe siqui --project "$PROJECT_ID" --region "$REGION" --format='value(status.url)')
SIQUI_HOST=${SERVICE_URL#https://}
```

O serviço aceita visitantes anônimos. A API exige a sessão do administrador para mutações. O frontend e a API têm a mesma origem, portanto a lista de origens CORS pode ficar vazia. O banco resolve o tenant pelo Host exato. Use o UUID da Siqui existente e o e-mail do owner atual para vincular esse endereço com o CLI de operador, preservando a identidade visual e o login.

```bash
(cd apps/backend && DATABASE_URL="$DATABASE_ADMIN_URL" venv/bin/python -m app.db.provision_tenant \
  --name Siqui --slug siqui --hostname "$SIQUI_HOST" \
  --existing-tenant-id "$SIQUI_TENANT_ID" --owner-email "$SIQUI_OWNER_EMAIL")
curl --fail "$SERVICE_URL/api/v1/tenant/context"
curl --fail "$SERVICE_URL/api/v1/public/events"
```

O piloto pode usar o login existente por senha e pasta pública. Para login Google ou pastas privadas, configure o client ID para o backend e o frontend (VITE_GOOGLE_CLIENT_ID no build, se usado pelo painel), o segredo do Google via Secret Manager e GOOGLE_REDIRECT_URI com o caminho /auth/callback nessa origem. Cadastre a origem e o redirect exatos no cliente OAuth.

## Processar um álbum na máquina do operador

Depois de configurar o DATABASE_URL de runtime da mesma base, na pasta apps/backend:

```bash
docker compose up -d redis
REDIS_URL=redis://127.0.0.1:6379/0 ./start_worker.sh --concurrency 1 --beat --schedule /tmp/facematch-celerybeat-schedule
```

Use apenas um Beat. Durante as importações ele consulta o banco a cada cinco segundos. Encerre o worker com Beat ao terminar o lote para permitir que o banco ocioso suspenda o compute. Uma nova importação permanece no PostgreSQL até o worker voltar.

## Aceite antes de enviar o link

Com o worker desligado, acesse o link direto /eventos/<slug> pelo celular, envie uma selfie autorizada, confira a primeira miniatura e baixe o original. Teste o primeiro acesso após inatividade. Verifique o login e uma mutação no painel, o 404 dos endpoints antigos e a negativa de acesso a imagens de outro evento. Reinicie a instância e repita a busca. Ligue o worker, importe pelo painel e confira as contagens. Registre latência, memória e bytes de saída. Verifique a restauração do backup do banco antes da divulgação.

## Implantação na AWS

A implantação multi-tenant na AWS (ADR-015) usa uma distribuição CloudFront na frente de um bucket S3 com o frontend e de uma instância EC2 que roda API, worker com Beat e Redis em Docker Compose, com o banco em um RDS privado. A infraestrutura é Terraform em `infra/terraform`; a sequência do operador está em `infra/terraform/README.md` e os scripts de deploy em `infra/deploy/README.md`. Diferenças em relação ao piloto:

- A imagem é o alvo `api` do Dockerfile, sem o frontend embutido. `FRONTEND_DIST` fica vazio e `VITE_STANDALONE_CLIENT` não é usado: o Hub e os subdomínios de clientes funcionam.
- O worker e o único Beat rodam na própria instância, não na máquina do operador.
- A configuração vem do SSM Parameter Store e é renderizada a cada deploy em um arquivo legível só por root. `DATABASE_URL` é a do papel `app_runtime`; a URL do dono nunca chega à instância.
- `ORIGIN_VERIFY_SECRETS` liga o `OriginGate`: a API só atende requisições que trazem o segredo enviado pela distribuição, e trata todas elas como HTTPS, porque a distribuição redireciona HTTP para HTTPS. O tenant continua vindo do `Host` exato.

### Publicar

Em operação normal ninguém roda estes comandos: cada merge em `main` publica o que mudou, pelo workflow descrito em `infra/deploy/README.md` ("Deploy contínuo"). À mão, com as credenciais do operador:

```bash
infra/deploy/deploy-backend.sh
infra/deploy/deploy-frontend.sh --wait
```

O backend é construído para `linux/amd64`, publicado no ECR com o SHA do commit e colocado em execução por um documento SSM que aceita apenas essa tag. O rollout espera os healthchecks e volta para a tag anterior se falhar. Para voltar manualmente a uma versão publicada:

```bash
infra/deploy/deploy-backend.sh --roll-only --tag <sha>
```

### Migrações

As migrações não fazem parte do deploy. Quando um commit traz migração, aplique-a antes de publicar, pelo túnel SSM, a partir de `apps/backend`:

```bash
../../infra/deploy/db-tunnel.sh
```

```bash
../../infra/deploy/db-owner-run.sh -- venv/bin/python -m app.db.migrate
../../infra/deploy/db-owner-run.sh -- venv/bin/python -m app.db.provision_context app_runtime
```

O primeiro preparo do banco (atributo `BYPASSRLS` do dono, criação de `app_runtime`) e a migração de dados do Neon estão em `infra/terraform/modules/database/README.md`.

### Aceite

Repita o aceite do piloto no endereço da distribuição: Hub, página de evento, busca por selfie, download, login e uma mutação no painel, importação pelo painel com o worker da instância e negativa de acesso a imagens de outro evento. Confirme também que uma chamada direta à instância, sem passar pela distribuição, não é atendida.
