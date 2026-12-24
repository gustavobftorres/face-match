# Testes do módulo backend

`instance_policy.tftest.hcl` usa o provider real com credenciais fictícias e fontes de dados substituídas para renderizar a política IAM de verdade: confirma que o papel da instância não menciona Secrets Manager nem RDS, lê apenas o próprio caminho de parâmetros, puxa só do repositório do projeto, que a zona e a VPC entregues ao módulo `database` são conhecidas no plano, antes de a instância existir, que o tipo padrão é `t3.small` e que swap menor que 2 GB é rejeitado.

O mesmo arquivo confere o documento de deploy: um único parâmetro `ImageTag` restrito a um SHA completo, interpolado uma única vez como argumento do script fixo, com o Compose e o script do diretório `instance/` embutidos e um `stack.env` sem segredos.

`backend.tftest.hcl` planeja o módulo com `mock_provider`, sem credenciais. Também cobre o parâmetro SecureString dos segredos de origem, a rotação com duas versões, as coordenadas de deploy e a rejeição de `REDIS_URL` como parâmetro. Verifica: listas em JSON para o pydantic-settings, cookies seguros, placeholders SecureString write-only, ausência de `DATABASE_ADMIN_URL`, IMDSv2 obrigatório, raiz gp3 cifrada de 30 GB, entrada só pela prefix list na porta da API, ECR imutável com scan, a consulta à VPC padrão sem `subnet_id`, o uso da VPC da subnet informada (sem consultas à VPC padrão) com `subnet_id`, `cpu_credits` padrão `standard`, o `name_prefix` do security group, e a rejeição de nomes de URL de banco indevidos.

```bash
cd infra/terraform/modules/backend && terraform init -backend=false && terraform test
```

O `.terraform.lock.hcl` gerado dentro do módulo é ignorado pelo git.

`origin_rotation.tftest.hcl` aplica o módulo com o provider AWS simulado e o provider random real, porque os segredos só são conhecidos depois do apply: confirma que a saída entregue ao CloudFront é a versão ativa, que o parâmetro da instância guarda todas as versões aceitas com a ativa primeiro e que uma versão retirada deixa de ser aceita.

`backend.tftest.hcl` também confere o repositório do cache de build (mutável, com expiração de manifestos sem tag, publicado em `deploy/ECR_CACHE_REPOSITORY_URL`), e `instance_policy.tftest.hcl` confere que a política da instância não o menciona.
