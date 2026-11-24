# Deployment

The pipeline is in [.github/workflows/ci-cd.yml](../.github/workflows/ci-cd.yml).

**On every pull request and every push to `main`,** CI runs:

| Job | Checks |
|---|---|
| App | Lint, types, unit tests, production build |
| Database | Every migration on a real Postgres, the access rules and server functions, and that the generated seed is up to date |
| End to end | The production build against the local Supabase stand-in, about 200 checks (`npm run test:e2e`) |
| Container image | The Docker image builds |

**On `main`, once all four pass,** the **Deploy to production** job:

1. Waits for your approval (GitHub environment `production`).
2. Applies new database migrations to your Supabase project (`supabase db push`), after printing them.
3. Builds the app's image, stores it in Montréal (Artifact Registry), and deploys it to **Cloud Run in Montréal** (`northamerica-northeast1`), next to Supabase's Canada (Central) region.
4. Checks that `/`, `/find`, `/info` and `/auth` answer.

Migrations run before the app, because they only add things: the running version keeps working with the new schema. Seeds are never applied (`server/supabase/config.toml`): they're the fictional demo data.

The deploy job does nothing until the setup below is done and the repository variable `DEPLOY_ENABLED` is `true`.

## One-time setup

### 1. GitHub: the `production` environment

In the repository, open **Settings → Environments → New environment**, and name it `production`.

- **Required reviewers:** yourself. Each deploy then waits for you to click **Review deployments → Approve** on the run.
- **Deployment branches and tags:** "Selected branches", with `main`.
- **Environment secrets:**
  - `SUPABASE_ACCESS_TOKEN`: create one in Supabase under your account (avatar) → **Access Tokens**.
  - `SUPABASE_DB_PASSWORD`: the database password, from **Project Settings → Database** (reset it there if you don't have it).

Then add these under **Settings → Secrets and variables → Actions → Variables** (repository variables):

| Variable | Value |
|---|---|
| `SUPABASE_PROJECT_REF` | The 20 letters in your project's dashboard URL: `supabase.com/dashboard/project/<ref>` |
| `SUPABASE_URL` | `https://<ref>.supabase.co` |
| `GCP_PROJECT_ID` | From step 3 |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | From step 3 |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | `github-deployer@<project-id>.iam.gserviceaccount.com` |
| `GCP_RUNTIME_SERVICE_ACCOUNT` | `health-y-app@<project-id>.iam.gserviceaccount.com` |
| `DEPLOY_ENABLED` | `true`, set last, once everything else is ready |

### 2. Supabase: record the migrations you already applied

You ran the migrations by hand in the SQL Editor, so Supabase's migration history doesn't list them, and `db push` would run them again. Record them first:

1. In the SQL Editor, run this query to see which migrations your project has:

   ```sql
   select * from (values
     ('001', to_regclass('public.profiles') is not null),
     ('002', to_regclass('public.audit_log') is not null),
     ('003', to_regclass('public.specialties') is not null),
     ('005', to_regclass('public.health_topics') is not null),
     ('006', to_regclass('public.notifications') is not null),
     ('007', to_regclass('public.partner_claims') is not null),
     ('008', to_regclass('public.prescription_confirmations') is not null),
     ('009', exists (select 1 from pg_constraint where conname = 'prescriptions_confirmed_has_clinic')),
     ('010', exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'provider_services' and column_name = 'description_fr')),
     ('011', exists (select 1 from pg_proc where proname = 'log_dose' and prosrc like '%v_today%')),
     ('012', exists (select 1 from pg_proc where proname = 'get_adherence' and prosrc like '%l.status is not null%')),
     ('013', exists (select 1 from pg_proc where proname = 'cancel_renewal_request'))
   ) as m(migration, applied);
   ```

   `004` has no check of its own: it was applied if `003` and `005` were.

2. In GitHub, open **Actions → Mark migrations as applied → Run workflow**. Enter the applied versions separated by spaces, for example `001 002 003 004 005 006 007 008 009`. Only list versions that are really applied: a listed version is never run again.

3. The run ends by printing what `db push` would apply next. The first deploy applies those.

New migrations need no step: add the file to `server/supabase/migrations/` as usual (`014_…sql`), and the next deploy applies it.

### 3. Google Cloud: Cloud Run in Montréal

You need a Google Cloud project with billing turned on. Run these commands in **Cloud Shell** (the `>_` button in the console), after setting the first two lines:

```bash
PROJECT_ID=your-project-id          # the project's ID, not its name
REPO=Ali-Chokr/health-y             # this GitHub repository
REGION=northamerica-northeast1      # Montréal

gcloud config set project "$PROJECT_ID"
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com \
  iamcredentials.googleapis.com sts.googleapis.com

# Where the images go, in Montréal.
gcloud artifacts repositories create health-y --repository-format=docker --location="$REGION"

# Two identities: the app at runtime (reads its secrets), and the pipeline (deploys).
gcloud iam service-accounts create health-y-app --display-name="Health-y app (Cloud Run)"
gcloud iam service-accounts create github-deployer --display-name="GitHub Actions deployer"
APP_SA="health-y-app@$PROJECT_ID.iam.gserviceaccount.com"
DEPLOYER="github-deployer@$PROJECT_ID.iam.gserviceaccount.com"
for role in roles/run.admin roles/artifactregistry.writer roles/secretmanager.viewer; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$DEPLOYER" --role="$role"
done
gcloud iam service-accounts add-iam-policy-binding "$APP_SA" \
  --member="serviceAccount:$DEPLOYER" --role=roles/iam.serviceAccountUser

# The app's secrets, stored in Montréal. Paste each value when asked, then press Ctrl+D twice.
gcloud secrets create supabase-anon-key --replication-policy=user-managed --locations="$REGION" --data-file=-
# Optional: account deletion (/me/privacy) and Claude for the search assistant.
gcloud secrets create supabase-service-role-key --replication-policy=user-managed --locations="$REGION" --data-file=-
gcloud secrets create anthropic-api-key --replication-policy=user-managed --locations="$REGION" --data-file=-
for secret in supabase-anon-key supabase-service-role-key anthropic-api-key; do
  gcloud secrets add-iam-policy-binding "$secret" --member="serviceAccount:$APP_SA" \
    --role=roles/secretmanager.secretAccessor 2>/dev/null || echo "skipped $secret (not created)"
done

# Workload Identity: GitHub Actions runs from this repository's main branch can act as the
# deployer, without any stored key.
gcloud iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
gcloud iam workload-identity-pools providers create-oidc health-y --location=global --workload-identity-pool=github \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
  --attribute-condition="assertion.repository == '$REPO' && assertion.ref == 'refs/heads/main'"
POOL=$(gcloud iam workload-identity-pools describe github --location=global --format='value(name)')
gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/$POOL/attribute.repository/$REPO"

# The value for the GitHub variable GCP_WORKLOAD_IDENTITY_PROVIDER:
gcloud iam workload-identity-pools providers describe health-y --location=global \
  --workload-identity-pool=github --format='value(name)'
```

The optional secrets are picked up automatically: the deploy attaches `supabase-service-role-key` and `anthropic-api-key` only if they exist. To change a secret later, add a new version (`gcloud secrets versions add <name> --data-file=-`), then redeploy.

### 4. First deploy

1. Set `DEPLOY_ENABLED` to `true`.
2. Merge a pull request into `main`, or run **Actions → CI/CD → Run workflow** on `main`.
3. When the checks pass, approve the deployment. Watch the run: the "Migrations to apply" step lists what is about to change in the database.
4. The run's summary shows the app's address (`https://health-y-….northamerica-northeast1.run.app`). In Supabase, add `<that address>/auth/confirm` to **Authentication → URL Configuration → Redirect URLs**, and set the **Site URL** to the address, so sign-up and password-reset links lead to the app.

A custom domain can be added later in Cloud Run (**Manage custom domains**); then update the Supabase URLs again.

## Rolling back

- **The app:** in the Cloud Run console, open the `health-y` service → **Revisions**, then send 100% of traffic to the previous one. From Cloud Shell:

  ```bash
  gcloud run revisions list --service=health-y --region=northamerica-northeast1
  gcloud run services update-traffic health-y --region=northamerica-northeast1 --to-revisions=<previous-revision>=100
  ```

  The next deploy sends traffic to the new revision again.
- **The database:** migrations aren't undone automatically. Write a new migration that reverses the change, and deploy it. Supabase's backups (point-in-time recovery, on paid plans) are the last resort.

## Scaling and cost

- Cloud Run runs **one instance** (`--max-instances=1`), and none while nobody visits (`--min-instances=0`). The first visit after a quiet period takes a few seconds longer.
- One instance because the rate limits (sign-in emails, the assistant, "report a mistake") are counted in the server's memory. Before allowing more instances, move them to the database (see the go-live checklist in [healthyplan.md](../healthyplan.md)).
- Cloud Run bills per request time. Set a budget alert under **Billing → Budgets & alerts** in Google Cloud.
