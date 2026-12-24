# Infraestrutura

Infraestrutura da implantação do Face Match na AWS, descrita como código. Substitui o piloto de cliente único no Cloud Run (ADR-012 em `AGENTS.md`) por uma implantação multi-tenant completa. O banco continua no Neon, fora da AWS.

| Diretório | Responsabilidade |
|---|---|
| `terraform/` | Todo o Terraform: bootstrap do estado remoto, módulos e o ambiente de produção. Sequência do operador, custos e decisões em `terraform/README.md`. |

Nada aqui contém segredos, URLs de banco ou domínios fixos. Valores sensíveis vivem no SSM Parameter Store e são gravados fora do repositório.
