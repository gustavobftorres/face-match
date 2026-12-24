# Módulos

Módulos reutilizáveis compostos por `envs/production`. Cada um tem testes de plano em `tests/`. Nenhum declara provider ou backend; cada um fixa apenas as versões exigidas.

| Módulo | Responsabilidade |
|---|---|
| `edge/` | Entrega pública: bucket do frontend, CloudFront, função da SPA, DNS e certificado opcionais. |
| `backend/` | Instância, identidade, rede, registro de imagens e parâmetros do backend. |
| `ci-roles/` | Papéis OIDC do GitHub Actions. |

Dependências entre módulos: `edge` recebe o DNS público do Elastic IP de `backend`; `backend` recebe `hub_hosts` e `app_base_domain` de `edge` apenas para os parâmetros SSM. A instância não depende da distribuição, então não há ciclo. `ci-roles` recebe ARNs dos dois.
