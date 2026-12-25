# Testes do módulo edge

`edge.tftest.hcl` planeja o módulo com `mock_provider`, sem credenciais. Verifica: sem domínio não há alias, ACM nem Route 53 e o certificado padrão é usado; com domínio há os três aliases, seis registros e SNI; zona existente é consultada em vez de criada; `domain_name` inválido é rejeitado; não existe `custom_error_response`; só a origem da API recebe `X-Origin-Verify`, e `/api/*` redireciona HTTP para HTTPS; as coordenadas de deploy do frontend são publicadas; um segredo de origem curto é rejeitado.

```bash
cd infra/terraform/modules/edge && terraform init -backend=false && terraform test
```

O `.terraform.lock.hcl` gerado dentro do módulo é ignorado pelo git.
