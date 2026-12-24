# Testes do módulo ci-roles

`ci_roles.tftest.hcl` planeja o módulo com `mock_provider`, sem credenciais. Verifica os sujeitos OIDC aceitos por cada papel (`local.trust_subjects`): plan e deploy apenas em `main` e no ambiente `production`, apply apenas no ambiente, nenhum `pull_request` nem curinga, e a rejeição de um repositório malformado. O JSON das políticas vem de data sources simulados, então o teste cobre os sujeitos que alimentam a confiança, não o documento renderizado.

```bash
cd infra/terraform/modules/ci-roles && terraform init -backend=false && terraform test
```

O `.terraform.lock.hcl` gerado dentro do módulo é ignorado pelo git.
