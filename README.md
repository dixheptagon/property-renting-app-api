# Property Renting App API

## Project Goal

This backend API handles the core logic for a property renting platform, including user authentication, payment processing, property management, booking systems, and scheduled background tasks to automate order reminders, completions, and cleanups.

## Tech Stack

- **Node.js**: Runtime environment
- **Express.js**: Web framework for building APIs
- **TypeScript**: Typed superset of JavaScript
- **Prisma**: ORM for database management
- **PostgreSQL**: Relational database
- **Cloudinary**: Cloud storage for images and files
- **Midtrans**: Payment gateway integration

## Local Setup Guide

**Prerequisites:** Node.js 24.x (`>=24.20.0 <25`) and npm 12.x. The pinned Node version is in `.nvmrc`.

1. **Install Dependencies**:

   ```bash
   npm install
   npm run prisma:generate
   ```

2. **Set Up Environment Variables**:
   - Copy `.env.example` to `.env.local` and fill in the required values (see Environment Variables section below).

3. **Run Database Migrations**:

   ```bash
   npm run migrate:dev
   ```

4. **Start the Development Server**:
   ```bash
   npm run dev
   ```

The application will run on the port specified in your `.env` file (default: 2000).

## Environment Variables

Create a `.env` file in the root directory with the following variables:

```env
PORT=2000
NODE_ENV=development
CLIENT_URL=your_client_url
LOCAL_DIRECT_URL=your_local_direct_url
JWT_ACCESS_SECRET=your_jwt_access_secret
JWT_REFRESH_SECRET=your_jwt_refresh_secret
DATABASE_URL=your_postgresql_database_url
SUPABASE_DIRECT_URL=your_supabase_direct_url
DOMAIN_URL=your_domain_url
ACTIVATION_ACCOUNT_URL=your_activation_account_url
RESEND_API_KEY=your_resend_api_key
RESEND_CLIENT_DOMAIN_APP=your_verified_sender_address
CLOUD_NAME=your_cloudinary_cloud_name
CLOUD_API_KEY=your_cloudinary_api_key
CLOUD_API_SECRET=your_cloudinary_api_secret
CLOUD_PAYMENT_PROOF_FOLDER_PATH=your_payment_proof_folder
CLOUD_TEMP_PROPERTIES_IMAGE_FOLDER_PATH=your_temp_properties_folder
CLOUD_TENANT_PROFILE_FOLDER_PATH=your_tenant_profile_folder
MIDTRANS_SERVER_KEY=your_midtrans_server_key
MIDTRANS_CLIENT_KEY=your_midtrans_client_key
FIREBASE_SERVICE_ACCOUNT=base64_encoded_firebase_service_account_json
```

## Database Management

This project uses Prisma as the ORM with PostgreSQL.

- **Run Migrations** (for development):

  ```bash
  npm run migrate:dev
  ```

- **Generate Prisma Client** (after schema changes):

  ```bash
  npx prisma generate
  ```

- **View Database** (optional, requires Prisma Studio):
  ```bash
  npx prisma studio
  ```

## Docker

The API can be built and run as a self-contained Docker image using `Dockerfile` and `compose.yaml`.

### Prerequisites

- Docker Desktop (or Docker Engine + Compose v2)
- A `.env` file in the project root (copy from `.env.example` and fill in the required values)

### Build and run

```bash
# Build the image
npm run docker:build

# Build and start the API in the background
npm run docker:up

# Follow API logs
npm run docker:logs

# Stop and remove containers
npm run docker:down
```

The container listens on the `PORT` from `.env` (currently `8000` in local `.env`; default `2000`). Compose maps that port from host to container and includes a healthcheck against `GET /`.

### Database migrations inside Docker

- When `RUN_MIGRATIONS=true`, the entrypoint runs `prisma migrate deploy` before starting the server.
- `compose.yaml` defaults `RUN_MIGRATIONS` to `true`; disable it with `RUN_MIGRATIONS=false` in `.env` or the shell.
- One-off Prisma commands always disable the startup migration to avoid duplicate runs:

```bash
# Apply existing migrations (prisma migrate deploy)
npm run docker:prisma:migrate

# Check migration status
npm run docker:prisma:status

# Create and apply a new development migration (writes back to ./prisma)
npm run docker:prisma:migrate:dev -- --name add_some_field

# Generate / validate the Prisma client and schema
npm run docker:prisma:generate
npm run docker:prisma:validate

# Seed demo data inside the container
npm run docker:seed
```

> **Note:** `prisma migrate dev` requires permission to create a shadow database. If your Supabase database user cannot create databases, run development migrations against a local Postgres instance or configure a `shadowDatabaseUrl`.

### Image details

- Multi-stage build based on `node:24.20.0-bookworm-slim` (matches `.nvmrc`).
- Runtime image contains only production dependencies, compiled `dist/`, Prisma schema/migrations, and email templates copied during the build.
- Runs as the non-root `node` user.
- `.env` files, `node_modules`, `dist`, logs, and git metadata are excluded via `.dockerignore`.
- `DATABASE_URL` connections automatically add `pgbouncer=true` when missing, for reliable connections through Supabase's transaction pooler.

## Cron Job Documentation

Scheduled background tasks are implemented using `node-cron` and are registered when the application starts. These tasks include:

- Auto-cancel pending payments after 2 hours
- Send order reminders for upcoming check-ins
- Auto-complete orders after check-out
- Delete temporary images daily

The jobs run in the API process. Keep this in mind when running more than one API instance, because each instance will register its own schedulers.

## Example API Endpoints

| Method | Endpoint                | Description             |
| ------ | ----------------------- | ----------------------- |
| POST   | `/auth/login`           | User login              |
| GET    | `/auth/tenant-profile`  | Get tenant profile      |
| POST   | `/booking/create-order` | Create a booking order  |
| GET    | `/booking/my-bookings`  | Get user's booking list |

## Deployment

The application is configured for deployment on Railway using the `Dockerfile` (`railway.toml` uses the `DOCKERFILE` builder). Ensure all environment variables are set in your Railway project settings. The image build runs `prisma generate` before compiling TypeScript so the generated Prisma client is always available. Set `RUN_MIGRATIONS=true` if you want the container to apply pending migrations on startup.
