# Testes da composição

`composition.tftest.hcl` planeja o ambiente inteiro com `mock_provider`, sem credenciais nem backend. Confirma que a composição não tem ciclo, que `hub_hosts` e `app_base_domain` usam o domínio da distribuição sem `domain_name` e o domínio próprio quando informado, que o documento de deploy é exposto, que um prefixo de sujeito OIDC sem `repo:` é rejeitado, que `GOOGLE_CLIENT_SECRET` só vira placeholder com `google_client_id` e é rejeitado quando listado à mão, que uma versão ativa inexistente do segredo de origem é rejeitada, que o banco é planejado com e sem domínio e expõe endereço, porta, nome, usuário mestre e ARN do segredo, que os name servers só aparecem para uma zona criada aqui e que `DATABASE_ADMIN_URL` é rejeitado.

```bash
cd infra/terraform/envs/production && terraform init -backend=false && terraform test
```
