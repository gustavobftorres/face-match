# Infraestrutura

Infraestrutura da implantação do Face Match na AWS, descrita como código. Substitui o piloto de cliente único no Cloud Run (ADR-012 em `AGENTS.md`) por uma implantação multi-tenant completa. O banco passa do Neon para um RDS PostgreSQL privado na mesma VPC.

| Diretório | Responsabilidade |
|---|---|
| `deploy/` | Scripts de deploy do backend e do frontend e auxiliares de acesso ao banco, usados pelo operador e pelo CI. |
| `terraform/` | Todo o Terraform: bootstrap do estado remoto, módulos e o ambiente de produção. Sequência do operador, custos e decisões em `terraform/README.md`. |

Nada aqui contém segredos, URLs de banco ou domínios fixos. Valores sensíveis vivem no SSM Parameter Store e são gravados fora do repositório.
