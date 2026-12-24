# Testes do módulo ci-roles

`ci_roles.tftest.hcl` planeja o módulo com o provider real, credenciais fictícias, validações desligadas e as fontes de dados remotas substituídas por `override_data`. Assim os documentos de política são renderizados de verdade e nenhuma chamada à AWS acontece. Verifica:

- os sujeitos OIDC de cada política de confiança, montados a partir do prefixo com IDs imutáveis: deploy em `main` e no ambiente `production`; plan, apply e migrate só no ambiente; nenhum `pull_request` nem curinga; o prefixo clássico continua aceito e prefixos malformados ou com curinga são rejeitados;
- que o papel de deploy só envia o documento de deploy a esta instância, lê somente esse documento, sem `AWS-RunShellScript`, sem curinga de documento, sem criar ou alterar documentos e sem ler os parâmetros do backend;
- que o papel migrate só inicia sessões nesta instância com o documento de encaminhamento de porta, só administra as próprias sessões e não tem shell nem `SendCommand`;
- que, por padrão, nenhum papel lê o segredo mestre, e que `allow_ci_master_secret_read = true` concede a leitura apenas ao migrate e apenas para o segredo deste banco;
- a rejeição de um repositório malformado.

```bash
cd infra/terraform/modules/ci-roles && terraform init -backend=false && terraform test
```

O `.terraform.lock.hcl` gerado dentro do módulo é ignorado pelo git.
- que o papel de deploy só publica no repositório das imagens e no do cache de build, e que os papéis de plan e migrate não escrevem em nenhum dos dois.
