# Módulo database

Banco PostgreSQL 16 no RDS para o Face Match, privado e acessível apenas pela instância do backend. Substitui o Neon a partir do cutover. Este README também é o roteiro do operador para os papéis no RDS (ADR-002), o acesso por túnel e a migração de dados.

## Arquivos

- `main.tf`: subnet group, security group, parameter group, instância RDS e parâmetros SSM de conexão.
- `variables.tf`, `outputs.tf`, `versions.tf`.
- `tests/`: testes com provider simulado.

## Recursos

| Recurso | Configuração |
|---|---|
| Instância | PostgreSQL `16` (mesma versão principal do `pgvector/pgvector:pg16` do CI), `db.t4g.micro`, single-AZ na zona da instância EC2, upgrade menor automático, sem IP público. |
| Armazenamento | 20 GB gp3 cifrados, crescimento automático até 50 GB. |
| Rede | Subnet group com as subnets da VPC do backend (ou `subnet_ids`). Security group com uma única regra: TCP 5432 a partir do security group da instância do backend. |
| TLS | Parameter group `postgres16` com `rds.force_ssl = 1`. |
| Backups | Automáticos por 7 dias, tags copiadas para snapshots, snapshot final `<prefixo>-postgres-final` na exclusão, backups automáticos mantidos após a exclusão, `deletion_protection = true`. |
| Senha mestre | `manage_master_user_password = true`: gerada e rotacionada pelo RDS no Secrets Manager. |
| Extras pagos | Performance Insights, monitoramento avançado e exportação de logs desligados. |
| Parâmetros SSM | `<parameter_path>/HOST`, `/PORT`, `/NAME`, `/IDENTIFIER`, tipo String. Nenhuma credencial. |

Mudanças que exigem reinício são aplicadas na janela de manutenção (`apply_immediately = false`).

## Por que a senha fica no Secrets Manager

As duas opções mantêm a senha fora do estado e do repositório:

- `manage_master_user_password = true` (escolhida): o RDS gera a senha, guarda em um segredo `rds!db-...`, rotaciona a cada sete dias e apaga o segredo junto com a instância. Custa cerca de US$ 0,40 por mês. Cada leitura fica registrada no CloudTrail e é controlada por IAM.
- `password_wo`: sem custo, mas o operador teria de gerar a senha, guardá-la em outro lugar, passá-la ao Terraform a cada troca e rotacioná-la à mão. O ponto fraco deixa de ser o estado e passa a ser onde essa senha mora.

Como a senha rotaciona, a URL do dono nunca é guardada: é montada na hora, a partir do segredo, na máquina do operador ou no runner.

## Entradas

| Variável | Padrão | Uso |
|---|---|---|
| `name_prefix` | — | Prefixo de nomes. |
| `parameter_path` | — | Caminho SSM dos parâmetros de conexão. |
| `vpc_id` | — | VPC do backend. |
| `subnet_ids` | `null` | Ao menos duas subnets em zonas diferentes, incluindo a zona da instância; por padrão todas as da VPC. |
| `client_security_group_id` | — | Security group da instância do backend, única origem aceita. |
| `availability_zone` | `null` | Zona do banco na criação. A composição passa a zona da subnet do backend, lida de `data.aws_subnet` e conhecida no plano, para evitar latência e tráfego entre zonas. Depois da criação o valor é ignorado (`ignore_changes`): trocar a subnet ou substituir a instância EC2 não substitui o banco. Para mover o banco de zona, faça-o de propósito, por snapshot. |
| `engine_version` | `16` | Só aceita a versão principal 16. |
| `instance_class` | `db.t4g.micro` | Classe da instância. |
| `allocated_storage_gb`, `max_allocated_storage_gb` | `20`, `50` | Tamanho inicial e teto. |
| `database_name` | `facematch` | Banco inicial. |
| `master_username` | `facematch_owner` | Usuário mestre; `app_runtime` é rejeitado. |
| `backup_retention_days` | `7` | De 1 a 35; zero é rejeitado. Uma conta no plano Free da AWS pode recusar 7 dias na criação (não verificado); use `1` e reaplique, ou migre a conta para o plano Paid. |
| `backup_window`, `maintenance_window` | `07:00-08:00`, `sun:08:30-sun:09:30` (UTC) | Madrugada no horário de Brasília. |
| `deletion_protection` | `true` | Desligue em um apply próprio antes de destruir. |

## Saídas

`instance_identifier`, `instance_arn`, `address`, `port`, `database_name`, `master_username`, `master_user_secret_arn`, `security_group_id`, `parameter_path`.

## Papéis no RDS e o ADR-002

O ADR-002 não muda: a API e o worker conectam apenas como `app_runtime`, e a verificação de inicialização (`app/db/runtime_role.py`) continua valendo. O que muda é quem é o dono das migrações.

### Usuário mestre: dono das migrações, nunca runtime

Segundo a documentação da AWS, o usuário mestre nasce como `LOGIN NOSUPERUSER INHERIT CREATEDB CREATEROLE NOREPLICATION` e membro de `rds_superuser`. Ele nunca serve como runtime, e a verificação de inicialização o rejeita por mais de um motivo que não depende de nada específico do RDS: tem `CREATEROLE` e é dono das tabelas criadas pelas migrações. A URL dele não é gravada em nenhum parâmetro, e o papel IAM da instância não tem acesso ao Secrets Manager.

### O dono precisa de BYPASSRLS, de forma permanente

Verificado no código do repositório:

- A migração `002_tenant_hostname_lookup.sql` começa com `SET LOCAL row_security = off` e copia `tenant_domains`, que tem FORCE RLS. Sem `BYPASSRLS` (ou superusuário) o PostgreSQL recusa a consulta, mesmo com a tabela vazia. Como `migrate.py` aplica tudo em uma transação, a falha não deixa migração pela metade.
- A migração 005 faz um backfill em `events`, também sob FORCE RLS.
- `provision_tenant.py` exige `rolsuper OR rolbypassrls` do papel conectado.
- As funções `SECURITY DEFINER` das migrações 004 a 008 usam `SET row_security = off` e executam como o dono. Se o dono perder `BYPASSRLS`, elas passam a falhar em produção (`list_public_hub_clients`, `claim_tenant_invitations`, `list_drive_index_work`, `register_self_service_tenant`, `list_expired_events`). O atributo não pode ser removido depois de migrar.

O `CREATE ROLE` documentado do usuário mestre não inclui `BYPASSRLS`. No RDS não existe superusuário disponível, então o atributo precisa ser concedido antes da primeira migração. Faça isso logo após o primeiro apply, com o banco ainda vazio e antes de qualquer outra coisa depender dele, com uma verificação que encerra com erro se o atributo não estiver ativo:

```bash
psql "$OWNER_URL" -v ON_ERROR_STOP=1 <<'SQL'
ALTER ROLE CURRENT_USER BYPASSRLS;
DO $$
BEGIN
  IF NOT (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'o dono das migracoes nao tem BYPASSRLS';
  END IF;
END $$;
SQL
echo "verificacao do dono: $?"
```

Um resultado diferente de `0` é uma parada obrigatória: não rode `app.db.migrate`. A migração 002 falharia de qualquer forma, mas o objetivo é descobrir isso antes de investir no banco.

**Não verificado sem um RDS real:** se o usuário mestre consegue conceder `BYPASSRLS` a si mesmo. No PostgreSQL 16 comum, só um superusuário ou um papel que já tem o atributo pode concedê-lo; o RDS estende os poderes de `rds_superuser`, e a expectativa é que o comando funcione.

Se o `ALTER ROLE` em si mesmo for recusado, tente um dono dedicado, criado pelo mestre antes de qualquer migração:

```sql
CREATE ROLE facematch_migrator LOGIN PASSWORD '<senha forte>' CREATEROLE BYPASSRLS;
GRANT rds_superuser TO facematch_migrator;
GRANT facematch_migrator TO CURRENT_USER WITH SET TRUE;
ALTER DATABASE facematch OWNER TO facematch_migrator;
```

No PostgreSQL 16 o criador de um papel recebe apenas a opção administrativa sobre ele; transferir a propriedade do banco exige poder assumir o novo dono, daí o `GRANT ... WITH SET TRUE` antes do `ALTER DATABASE`. Depois conecte como `facematch_migrator` e repita a verificação de `BYPASSRLS` acima antes de migrar.

Nesse caso todas as migrações, `provision_context` e `provision_tenant` rodam como `facematch_migrator`, a senha dele vive apenas no cofre de senhas do operador (nunca no SSM nem na instância) e o usuário mestre fica reservado para emergências. `rds_superuser` é necessário para `CREATE EXTENSION vector`. Se o `CREATE ROLE ... BYPASSRLS` também for recusado, o RDS não atende às migrações como estão e a decisão precisa voltar ao time antes do cutover. Tudo neste parágrafo é igualmente não verificado.

Outros pontos a conferir na primeira conexão, também não verificados:

```sql
SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database();
SELECT name, default_version FROM pg_available_extensions WHERE name = 'vector';
SHOW rds.force_ssl;
```

O dono do banco deve ser o usuário mestre (no PostgreSQL 15+ o esquema `public` pertence a `pg_database_owner`, isto é, ao dono do banco, e as migrações criam objetos nele). A extensão `vector` deve estar disponível.

### Papel de runtime

Criado por SQL pelo dono, como manda a seção 3 de `AGENTS.md`, e nunca pelo console:

```sql
CREATE ROLE app_runtime LOGIN PASSWORD '<senha forte>' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
```

Não conceda a ele `rds_superuser`, nenhum papel `pg_*` nem participação no dono. Depois rode `python -m app.db.provision_context app_runtime` com a URL do dono. No PostgreSQL 16 o criador recebe participação administrativa no papel criado (o dono vira membro de `app_runtime`, não o contrário), o que não afeta a verificação de inicialização, que olha as participações de `app_runtime`. A confirmação definitiva é a API subir com a `DATABASE_URL` de runtime: se a verificação recusar, a mensagem lista o motivo. Esse comportamento no RDS não foi verificado.

A `DATABASE_URL` de runtime gravada no SSM é:

```
postgresql://app_runtime:<senha codificada para URL>@<address>:5432/<database_name>?sslmode=require
```

`sslmode=require` cifra a conexão sem validar o certificado. Para `verify-full` a imagem do backend precisaria incluir o pacote de CAs do RDS; fica como evolução.

## Acesso do operador: túnel SSM

O banco não tem endereço público. O dono conecta por um encaminhamento de porta do Session Manager através da instância do backend, que é a única máquina autorizada no security group do banco. A instância só repassa bytes: a senha e a URL do dono existem apenas no processo local do operador.

Os scripts `infra/deploy/db-tunnel.sh` e `infra/deploy/db-owner-run.sh` fazem o mesmo que os comandos abaixo sem depender do diretório do Terraform (`infra/deploy/README.md`); os comandos ficam aqui como referência do que eles executam.

Pré-requisitos locais: AWS CLI com o plugin do Session Manager, `jq`, cliente PostgreSQL 16. Em `infra/terraform/envs/production`:

```bash
aws ssm start-session --target "$(terraform output -raw instance_id)" \
  --document-name AWS-StartPortForwardingSessionToRemoteHost \
  --parameters "{\"host\":[\"$(terraform output -raw database_address)\"],\"portNumber\":[\"5432\"],\"localPortNumber\":[\"15432\"]}"
```

Em outro terminal, no mesmo diretório:

```bash
export PGPASSWORD=$(aws secretsmanager get-secret-value \
  --secret-id "$(terraform output -raw database_master_user_secret_arn)" \
  --query SecretString --output text | jq -r .password)
export OWNER_URL="postgresql://$(terraform output -raw database_master_username)@127.0.0.1:15432/$(terraform output -raw database_name)?sslmode=require"
psql "$OWNER_URL" -c "SELECT current_user, rolbypassrls FROM pg_roles WHERE rolname = current_user"
```

A senha vai em `PGPASSWORD` e não na URL, porque a senha gerada pelo RDS contém pontuação que precisaria ser codificada. O `libpq`, usado pelo `psql` e pelo `psycopg`, lê a variável. Para validar o certificado pelo túnel, baixe o pacote de CAs do RDS e use o nome real com `hostaddr`:

```bash
export OWNER_URL="postgresql://<master_username>@<address>:15432/<database_name>?hostaddr=127.0.0.1&sslmode=verify-full&sslrootcert=global-bundle.pem"
```

Com `OWNER_URL` definido, os comandos da seção 3 de `AGENTS.md` funcionam sem alteração, por exemplo:

```bash
(cd apps/backend && DATABASE_URL="$OWNER_URL" venv/bin/python -m app.db.migrate)
(cd apps/backend && DATABASE_URL="$OWNER_URL" venv/bin/python -m app.db.provision_context app_runtime)
```

Ao terminar, `unset PGPASSWORD OWNER_URL` e encerre a sessão do túnel. A senha lida vale até a próxima rotação (sete dias); leia o segredo de novo a cada uso.

No GitHub Actions o mesmo fluxo usa o papel `github-migrate` (ver `modules/ci-roles/README.md`), só assumível no ambiente protegido `production`. A leitura do segredo pelo pipeline é desligada por padrão.

## Migração de dados (Neon → RDS no cutover)

O esquema do RDS vem das migrações do repositório; do Neon vêm apenas os dados. Um dump completo (esquema e dados) não deve ser restaurado no RDS: se o banco de origem usa `lakebase_vector`, o dump traz `CREATE EXTENSION lakebase_vector` e o índice `USING lakebase_ann`, que não existem no RDS. A migração 006 já trata a diferença: sem `lakebase_vector` ela cria a extensão `vector` e não cria o índice ANN. A busca usa distância exata (ADR-011), então a falta do índice não muda os resultados.

1. **Preparar o RDS** como no passo 6 de `infra/terraform/README.md`: `BYPASSRLS` no dono, `app.db.migrate`, `CREATE ROLE app_runtime`, `provision_context`.
2. **Conferir a origem** com a URL de dono do Neon:
   ```sql
   SHOW server_version;
   SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector', 'lakebase_vector');
   SELECT name FROM schema_migrations ORDER BY name;
   SELECT encoding::text FROM event_faces LIMIT 1;
   ```
   A lista de migrações precisa ser idêntica à do RDS; aplique as pendentes no Neon antes. O texto do vetor deve ter a forma `[0.1,0.2,...]` com 128 valores, que é o formato de entrada do `pgvector`. Se a origem for `lakebase_vector`, a compatibilidade desse formato com o `pgvector` do RDS não foi verificada: restaure primeiro em um banco de teste. O `pg_dump` deve ser da mesma versão principal da origem ou mais novo. Se `SHOW server_version` mostrar 17, use o caminho "Origem PostgreSQL 17" abaixo no lugar dos passos 4 e 5.
3. **Congelar escritas**: pare o worker e o Beat do operador e tire o tráfego do serviço do Cloud Run (ou aceite perder o que for escrito depois do dump: sessões, contadores e pedidos).
4. **Exportar só os dados**, sem a tabela de controle de migrações. O papel de origem precisa ignorar RLS, o que o dono atual já faz (é exigência de `provision_tenant`):
   ```bash
   pg_dump "$NEON_OWNER_URL" --data-only --no-owner --no-privileges --schema=public \
     --exclude-table=public.schema_migrations -Fc -f facematch-data.dump
   ```
5. **Importar pelo túnel**, em uma transação, com gatilhos e verificações de chave estrangeira desligados durante a carga:
   ```bash
   PGOPTIONS='-c session_replication_role=replica' pg_restore --data-only --no-owner --no-privileges \
     --single-transaction --exit-on-error -d "$OWNER_URL" facematch-data.dump
   ```
   O modo `replica` evita que o gatilho de `tenant_domains` grave de novo em `tenant_hostname_lookup`, que já vem no dump, e dispensa a ordem de carga entre tabelas com chaves estrangeiras. As tabelas de destino precisam estar vazias, como ficam após `app.db.migrate` em um banco novo. Não verificado: se `rds_superuser` pode definir `session_replication_role`. Se for recusado, exporte com `--exclude-table-data=public.tenant_hostname_lookup` e restaure sem `PGOPTIONS`, deixando o gatilho preencher a tabela; nesse caminho um erro de ordem de chave estrangeira aborta a transação sem deixar dados parciais.
   **Origem PostgreSQL 17** (não verificado): o `pg_dump` 17 grava `SET transaction_timeout = 0`, parâmetro que o PostgreSQL 16 não conhece, e o `pg_restore` 17 o envia mesmo em formato custom. Exporte em formato texto com o `pg_dump` 17, remova essa linha e carregue com `psql` em uma única transação:
   ```bash
   pg_dump "$NEON_OWNER_URL" --data-only --no-owner --no-privileges --schema=public \
     --exclude-table=public.schema_migrations -Fp -f facematch-data.sql
   sed -i.bak '/^SET transaction_timeout/d' facematch-data.sql
   PGOPTIONS='-c session_replication_role=replica' psql "$OWNER_URL" -1 -v ON_ERROR_STOP=1 -f facematch-data.sql
   ```
   Apague também `facematch-data.sql` e `facematch-data.sql.bak` no encerramento.
6. **Reaplicar os grants**: `python -m app.db.provision_context app_runtime` com `OWNER_URL`. Grants não fazem parte de um dump de dados.
7. **Verificar**, rodando nos dois bancos como dono e comparando as saídas:
   ```sql
   SELECT format('SELECT %L AS tabela, count(*) FROM public.%I', tablename, tablename)
   FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename \gexec

   SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
   FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname;
   ```
   Só no RDS:
   ```sql
   SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';
   SELECT count(*) AS faces, count(DISTINCT event_id) AS eventos, min(vector_dims(encoding)), max(vector_dims(encoding)) FROM event_faces;
   SELECT (SELECT count(*) FROM tenant_domains) = (SELECT count(*) FROM tenant_hostname_lookup) AS lookup_em_dia;
   ```
   As contagens por tabela e as colunas de RLS devem ser iguais nos dois lados, as dimensões devem ser 128 e `lookup_em_dia` deve ser verdadeiro. Conectado como `app_runtime` pelo túnel, `SELECT count(*) FROM events` deve devolver zero (sem contexto de tenant não há linhas) e `SELECT public.lookup_tenant_hostname('<hostname de um cliente>')` deve devolver o tenant.
8. **Apontar a aplicação**: grave a `DATABASE_URL` de runtime no SSM, reinicie o backend e confirme que a verificação de inicialização passa. Vincule os novos hostnames dos clientes com `provision_tenant --existing-tenant-id` e teste `/api/v1/tenant/context`, `/api/v1/public/events`, uma busca por selfie e um download.
9. **Encerrar**: apague `facematch-data.dump` (contém e-mails, hashes de senha e vetores faciais) e mantenha o Neon intacto para rollback até a validação terminar. Só então o ADR-012 é substituído.

Este roteiro foi escrito antes de existir um RDS. O RDS de produção já foi preparado e migrado e `DATABASE_URL` no SSM já é a URL de runtime; o texto permanece como referência para repetir a operação, e os comandos não foram reexecutados a partir deste repositório.
