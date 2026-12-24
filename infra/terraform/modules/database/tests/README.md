# Testes do módulo database

`database.tftest.hcl` planeja o módulo com `mock_provider`, sem credenciais. Verifica: PostgreSQL 16 com upgrade menor automático; `db.t4g.micro` single-AZ na zona informada; 20 GB gp3 cifrados com teto de 50 GB; sem acesso público; entrada na porta 5432 somente a partir do security group do backend, sem CIDR nem prefix list; senha mestre gerenciada pelo RDS, sem `password` nem `password_wo`; proteção contra exclusão e snapshot final; backups de sete dias; nenhum extra pago de monitoramento; parameter group com `rds.force_ssl=1`; apenas `HOST`, `PORT`, `NAME` e `IDENTIFIER` como parâmetros String; a saída com o ARN do segredo mestre; subnets explícitas; e a rejeição de uma única subnet, de `app_runtime` como usuário mestre, de backups desligados e de outra versão principal.

`zone_stability.tftest.hcl` faz um apply simulado (o `mock_provider` não chama a AWS) com a zona `us-east-1a` e depois planeja com `us-east-1b`: a zona planejada continua `us-east-1a`, provando que uma mudança de zona após a criação é ignorada em vez de substituir o banco.

```bash
cd infra/terraform/modules/database && terraform init -backend=false && terraform test
```

O `.terraform.lock.hcl` gerado dentro do módulo é ignorado pelo git.
