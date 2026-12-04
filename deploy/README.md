# RapidMed on doubleA

The split rollout uses three images. The API listens on port `4000` and uses the PostgreSQL Secret and upload claim. The admin dashboard and public catalog each serve their web files on port `8080`. Traefik routes `rapidmed-dashboard.doubleas.nl/api` and `rapidmed.doubleas.nl/api/catalog` to the API service. Patient data and documents require dashboard authentication.

## Split image builds

From the repository root, use the three Dockerfile targets. Source your local `.env`, or copy `.env.example` if you need the defaults.

```sh
. ./.env
docker buildx build --platform "$RAPIDMED_PLATFORM" --target api --tag "$RAPIDMED_API_IMAGE" --push .
docker buildx build --platform "$RAPIDMED_PLATFORM" --target dashboard --tag "$RAPIDMED_DASHBOARD_IMAGE" --push .
docker buildx build --platform "$RAPIDMED_PLATFORM" --target catalog --tag "$RAPIDMED_CATALOG_IMAGE" --push .
```

Apply the matching API, dashboard, and catalog manifests from your cluster configuration. The database, runtime Secret and upload claim in the sections below are shared prerequisites. The checked-in `deploy/k8s/kustomization.yaml` is for the single-image rollout described in section 4.

## 1. Provision shared PostgreSQL

Apply `deploy/db/cloudnativepg.yaml` in `aa-postgres18-ota`. Fill `stringData.password` with a fresh RapidMed password before applying. This creates `rapidmed-db-auth`, the `rapidmed_app` role, and its `rapidmed-ota-db` database on `doublea-postgres18-ota`. Verify that CloudNativePG has reconciled both the role and database. [CloudNativePG role management](https://cloudnative-pg.io/docs/current/declarative_role_management/) · [CloudNativePG database management](https://cloudnative-pg.io/docs/current/declarative_database_management/)

The app connects to `doublea-postgres18-ota-rw.aa-postgres18-ota.svc.cluster.local:5432` and creates its tables and first admin on startup against an empty database. If you are moving an existing installation, restore the database under `rapidmed_app` and copy the matching files from `backend/uploads/` to the claim before starting the app. The database stores each file's name and metadata.

## 2. Prepare Kubernetes

Apply `deploy/k8s/service.yaml` and `deploy/k8s/uploads.yaml` in `aa-rapidmed-ota` before starting any app pods. The commands below are for `kubectl` users. Substitute your kubeconfig context if it is named differently from `doubleA`.

```sh
kubectl --context doubleA get namespace aa-rapidmed-ota
kubectl --context doubleA -n aa-rapidmed-ota apply \
  -f deploy/k8s/service.yaml -f deploy/k8s/uploads.yaml
kubectl --context doubleA -n aa-rapidmed-ota get svc/rapidmed pvc/rapidmed-uploads
kubectl --context doubleA -n aa-rapidmed-ota get secret doublea-registry
```

The claim requests 10 GiB from the default StorageClass. Set `spec.storageClassName` in `uploads.yaml` before applying if doubleA uses a particular class for uploads. The storage driver must allow UID/GID `1001` to write the mounted directory. A StorageClass with `WaitForFirstConsumer` can leave the claim pending until the Deployment starts. [Kubernetes storage class documentation](https://kubernetes.io/docs/concepts/storage/storage-classes/#volume-binding-mode)

Point `rapidmed-dashboard.doubleas.nl` for the admin dashboard and `rapidmed.doubleas.nl` for the public catalog at the doubleA Traefik address. For the single-image rollout, both hostnames are configured in `deploy/k8s/ingress.yaml`.

```sh
kubectl --context doubleA -n aa-rapidmed-ota apply -f deploy/k8s/ingress.yaml
```

## 3. Configure the runtime secret

For a YAML-based cluster UI, fill and apply `deploy/k8s/runtime-secret.example.yaml` in `aa-rapidmed-ota`. Use the same database password as in `rapidmed-db-auth` and percent-encode it in `DATABASE_URL`. Enter the initial admin email and password, and generate a JWT secret with `openssl rand -hex 32`. The initial admin password is read when a fresh database is initialized.

If you provision the runtime secret with `kubectl` instead, copy the `.env` template. The `.env` files are ignored by Git and excluded from the Docker build context. Use the same values as for the YAML, with one unquoted `KEY=value` entry per line.

```sh
cp -n deploy/k8s/.env.example deploy/k8s/.env
```

If the database uses a private CA, get its public CA certificate and add `&sslrootcert=/etc/rapidmed/postgres/ca.crt` to `DATABASE_URL`. Create `rapidmed-postgres-ca` in `aa-rapidmed-ota` with the certificate under `ca.crt`.

```sh
kubectl --context doubleA -n aa-rapidmed-ota create secret generic rapidmed-postgres-ca \
  --from-file=ca.crt=./postgres-ca.crt --dry-run=client -o yaml |
  kubectl --context doubleA apply --server-side -f -
```

```sh
kubectl --context doubleA -n aa-rapidmed-ota create secret generic rapidmed-runtime \
  --from-env-file=deploy/k8s/.env --dry-run=client -o yaml |
  kubectl --context doubleA apply --server-side -f -
```

## 4. Roll out the single-image deployment

The build `.env` defaults to `docker.io/aboudi17/rapidmed:v1` and `linux/amd64`. Set `RAPIDMED_PLATFORM` to the Kubernetes nodes' Linux architecture. Keep the image repository and tag in `deploy/k8s/kustomization.yaml` in sync with the build `.env`. Use a new image tag for each release because the Deployment uses `IfNotPresent`.

```sh
cp -n .env.example .env
. ./.env
docker buildx build --platform "$RAPIDMED_PLATFORM" --tag "$RAPIDMED_IMAGE" --push .
```

After the push succeeds, apply the full set and wait for the Deployment.

```sh
kubectl --context doubleA apply -k deploy/k8s
kubectl --context doubleA -n aa-rapidmed-ota rollout status deployment/rapidmed --timeout=5m
kubectl --context doubleA -n aa-rapidmed-ota get pvc,ingress,certificates
```

Visit the dashboard hostname, sign in, and upload an equipment photo. Open the catalog hostname and check the same item and photo. The pod mounts `rapidmed-uploads` at `/data/uploads` for photos, documents and generated reports. Keep a backup of the PostgreSQL database and the volume together. The Deployment uses a single replica with `Recreate` so one pod writes to the claim, with a brief interruption during rollouts.
