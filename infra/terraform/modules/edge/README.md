# Módulo edge

Entrega pública do Face Match: uma distribuição CloudFront na frente do bucket do frontend e da API.

## Arquivos

- `main.tf`: bucket S3 privado com OAC e política restrita à distribuição, CloudFront Function, distribuição e parâmetros de build do frontend.
- `dns.tf`: zona Route 53 (criada ou consultada), certificado ACM em `us-east-1` com validação DNS e registros alias. Tudo condicionado a `domain_name`.
- `spa-rewrite.js`: função viewer-request (runtime `cloudfront-js-2.0`). Reescreve para `/index.html` todo caminho cujo último segmento não tem ponto. Os slugs de evento não contêm ponto, então rotas como `/eventos/<slug>` caem na SPA e arquivos como `/assets/app.js` seguem para o S3.
- `variables.tf`, `outputs.tf`, `versions.tf` (exige o alias de provider `aws.us_east_1`).
- `tests/`: testes de plano com provider simulado.

## Comportamentos da distribuição

| Caminho | Origem | Cache | Detalhes |
|---|---|---|---|
| padrão | S3 (OAC) | `Managed-CachingOptimized` | GET/HEAD/OPTIONS, compressão, `Managed-SecurityHeadersPolicy`, função da SPA. |
| `/api/*` | EC2, HTTP na porta de origem | `Managed-CachingDisabled` | Todos os métodos, `Managed-AllViewer` (Host, cookies e query strings do visitante), cabeçalhos de origem `X-Forwarded-Proto: https` e `X-Origin-Verify: <segredo>`, timeout de leitura de 60 s. |

O CloudFront sobrescreve qualquer `X-Forwarded-Proto` enviado pelo visitante com o valor fixo da origem. O valor é sempre `https` porque o comportamento redireciona HTTP para HTTPS. A API só aplica o cabeçalho depois de validar `X-Origin-Verify`, o segredo compartilhado que prova que a requisição veio desta distribuição (`origin_verify_secret`, gerado no módulo `backend`). O valor do segredo fica visível na configuração da distribuição e no estado.

A política do bucket concede `s3:ListBucket` à distribuição para que um arquivo inexistente responda `404` em vez de `403`.

## Domínio opcional

- `domain_name = null`: certificado padrão do CloudFront, nenhum alias, nenhum recurso de Route 53 ou ACM. `hub_hosts` e `app_base_domain` são o domínio da distribuição. Subdomínios de clientes não funcionam nesse modo; serve para o smoke test do Hub e para um cliente registrado nesse hostname.
- `domain_name = "exemplo.com"`: certificado para `exemplo.com` e `*.exemplo.com`, aliases e registros A/AAAA para o ápice, `www` e `*`, TLS mínimo `TLSv1.2_2021`. `hub_hosts` vira `["exemplo.com", "www.exemplo.com"]`.

## Entradas

| Variável | Padrão | Uso |
|---|---|---|
| `name_prefix` | — | Prefixo de nomes (`facematch-production`). |
| `parameter_path` | — | Caminho SSM dos parâmetros de build do frontend. |
| `domain_name` | `null` | Domínio ápice opcional. |
| `create_hosted_zone` | `true` | Criar a zona ou consultar uma existente. |
| `api_origin_domain_name` | — | DNS público do Elastic IP do backend. |
| `api_origin_port` | `8000` | Porta HTTP da origem. |
| `api_path_pattern` | `/api/*` | Caminhos enviados à API. |
| `api_origin_read_timeout_seconds` | `60` | Tempo de resposta tolerado da API. |
| `price_class` | `PriceClass_All` | Inclui os pontos de presença da América do Sul. |
| `google_client_id` | `null` | Publica `VITE_GOOGLE_CLIENT_ID` quando informado. |
| `deploy_parameter_path` | — | Caminho SSM das coordenadas de deploy. |
| `origin_verify_secret` | — | Segredo enviado em `X-Origin-Verify`; sensível, mínimo de 32 caracteres. |

## Saídas

`distribution_id`, `distribution_arn`, `distribution_domain_name`, `frontend_bucket_name`, `frontend_bucket_arn`, `hub_hosts`, `app_base_domain`, `site_url`, `parameter_path`, `hosted_zone_id`, `name_servers`.

Parâmetros SSM criados em `parameter_path`: `VITE_HUB_HOSTS` (separado por vírgulas), `VITE_APP_BASE_DOMAIN` e, se informado, `VITE_GOOGLE_CLIENT_ID`. `infra/deploy/deploy-frontend.sh` lê esses valores antes do `npm run build`.

Parâmetros SSM criados em `deploy_parameter_path`: `FRONTEND_BUCKET`, `DISTRIBUTION_ID` e `SITE_URL`. Só existem depois que a distribuição é criada, e é por eles que o script de deploy do frontend sabe se pode rodar.
