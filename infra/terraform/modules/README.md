# Módulos

Módulos reutilizáveis compostos por `envs/production`. Cada um tem testes de plano em `tests/`. Nenhum declara provider ou backend; cada um fixa apenas as versões exigidas.

| Módulo | Responsabilidade |
|---|---|
| `edge/` | Entrega pública: bucket do frontend, CloudFront, função da SPA, DNS e certificado opcionais. |
| `backend/` | Instância, identidade, rede, registro de imagens e parâmetros do backend. |
| `database/` | RDS PostgreSQL privado e seus parâmetros de conexão. |
| `ci-roles/` | Papéis OIDC do GitHub Actions. |

Dependências entre módulos: `edge` recebe o DNS público do Elastic IP de `backend`; `backend` recebe `hub_hosts` e `app_base_domain` de `edge` apenas para os parâmetros SSM. A instância não depende da distribuição, então não há ciclo. `database` recebe de `backend` a VPC, o security group cliente e a zona; `backend` não recebe nada de `database` (a `DATABASE_URL` é gravada fora do Terraform), então também não há ciclo. `edge` recebe de `backend` o segredo de origem. `ci-roles` recebe ARNs dos três.
