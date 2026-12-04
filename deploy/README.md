# RapidMed on doubleA

One image serves the staff dashboard and its API on port `4000`, and the public equipment catalog on port `4001`. Traefik assigns each site its own HTTPS hostname in the existing `aa-rapidmed-ota` namespace. The catalog serves product details and images through `/api/catalog`. Patient data and documents require dashboard authentication.

## Shared PostgreSQL

The app connects to `doublea-postgres18-ota-rw.aa-postgres18-ota.svc.cluster.local:5432`. From a shell with access to the shared server, set `RAPIDMED_DB_ADMIN_URL` to a maintenance connection such as the `postgres` database, with a role that can create roles and databases. Then create `rapidmed-ota-db` and its `rapidmed_app` login. `\password` prompts for the new login's password.

```sh
psql -X --dbname "$RAPIDMED_DB_ADMIN_URL" --file deploy/db/provision.sql
psql -X --dbname "$RAPIDMED_DB_ADMIN_URL" -c '\password rapidmed_app'
```

The app creates its tables and first admin on startup against an empty `rapidmed-ota-db` database. If you are moving an existing installation, restore the database under `rapidmed_app` and copy the matching files from `backend/uploads/` to the claim before starting the app. The database stores each file's name and metadata.

## Image and environment

From the repository root, copy the templates if needed. Both `.env` files are ignored by Git and excluded from the Docker build context.

```sh
cp -n .env.example .env
cp -n deploy/k8s/.env.example deploy/k8s/.env
```

- The build `.env` defaults to `docker.io/aboudi17/rapidmed:v1` and `linux/amd64`. Set `RAPIDMED_PLATFORM` to the Kubernetes nodes' Linux architecture. Use a new image tag for each release because the Deployment uses `IfNotPresent`.
- In `deploy/k8s/.env`, fill in the database URL reachable from the cluster, the initial admin email and password, and a JWT secret generated with `openssl rand -hex 32`. Use one unquoted `KEY=value` entry per line for `kubectl`. The initial admin password is read when a fresh database is initialized.

If the database uses a private CA, get its public CA certificate and add `&sslrootcert=/etc/rapidmed/postgres/ca.crt` to `DATABASE_URL`. Mount the CA using the optional Secret:

```sh
kubectl --context doubleA -n aa-rapidmed-ota create secret generic rapidmed-postgres-ca \
  --from-file=ca.crt=./postgres-ca.crt --dry-run=client -o yaml |
  kubectl --context doubleA apply --server-side -f -
```

```sh
. ./.env
docker buildx build --platform "$RAPIDMED_PLATFORM" --tag "$RAPIDMED_IMAGE" --push .
```

## Kubernetes and DNS

1. Keep the image repository and tag in `deploy/k8s/kustomization.yaml` in sync with the build `.env`. The Deployment uses `doublea-registry` as its pull secret. Ensure the secret exists in `aa-rapidmed-ota` and has access to the image.
2. Replace both example hostnames throughout `deploy/k8s/ingress.yaml` and point their DNS records at the doubleA Traefik address. The routes use the `web` and `websecure` entry points and the `letsencrypt-prod` ClusterIssuer.
3. Check `deploy/k8s/uploads.yaml`. The `rapidmed-uploads` PVC requests 10 GiB from the cluster's default StorageClass. Set `spec.storageClassName` if doubleA uses a particular class for persistent uploads. The storage driver must allow UID/GID `1001` to write the mounted directory.
4. Apply to the `doubleA` kubeconfig context. Substitute your context name if it is different.

```sh
kubectl --context doubleA -n aa-rapidmed-ota get secret doublea-registry

kubectl --context doubleA -n aa-rapidmed-ota create secret generic rapidmed-runtime \
  --from-env-file=deploy/k8s/.env --dry-run=client -o yaml |
  kubectl --context doubleA apply --server-side -f -

kubectl --context doubleA apply -k deploy/k8s
kubectl --context doubleA -n aa-rapidmed-ota rollout status deployment/rapidmed --timeout=5m
kubectl --context doubleA -n aa-rapidmed-ota get pvc,ingress,certificates
```

Visit the dashboard hostname, sign in, and upload an equipment photo. Open the catalog hostname and check the same item and photo. The pod mounts `rapidmed-uploads` at `/data/uploads` for photos, documents and generated reports. Keep a backup of the PostgreSQL database and the volume together. The Deployment uses a single replica with `Recreate` so one pod writes to the claim, with a brief interruption during rollouts.
