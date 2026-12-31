<!-- CODEGRAPH_START -->
## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->

# Project Development Guidelines for AI Assistants

This document outlines the core conventions, architecture, technologies, and patterns used in **Movie Tracker**. Adhere to these guidelines strictly to maintain code consistency and quality across the monorepo.

---

## 1. General Project Context

- **Structure:** Monorepo managed with **pnpm workspaces** (`pnpm@10.29.1`) and **Turborepo**.
  - **`apps/frontend`**: Nuxt 4 web application (Vue 3, TypeScript, TanStack Vue Query, SCSS + CSS Modules, Feature-Sliced Design).
  - **`apps/backend`**: NestJS 11 REST API service (`/api`), Drizzle ORM, PostgreSQL, Redis, Zod (`nestjs-zod`), Scalar OpenAPI docs (`/api/docs`).
  - **`apps/migrations`**: Standalone PostgreSQL migration runner (`drizzle-orm/node-postgres/migrator`) packaged as its own lightweight Docker image for Kubernetes/Argo CD sync jobs.
  - **`packages/database`**: Drizzle ORM PostgreSQL schema, relations, and SQL migrations (`@movie-tracker/database`).
  - **`packages/types`**: Shared TypeScript domain types, enums, and constants (`@movie-tracker/types`).
  - **`packages/utils`**: Shared pure utilities and `FetchClient` (`@movie-tracker/utils`).
  - **`packages/email-templates`**: React Email templates rendered by the backend mailer (`@movie-tracker/email-templates`).
  - **`kube/`**: Production 2-node K3s Kubernetes configuration (Helm charts, Argo CD, SOPS + age secrets, observability). See [`kube/README.md`](kube/README.md).
  - **`scripts/`**: Release and CI helper scripts (`release.sh`, `detect-changed-apps.sh`, `update-k8s-version.sh`).
- **Package Manager & Runtime:** Always use **pnpm** (`pnpm i`, `pnpm add`, `pnpm --filter=<pkg> ...`, `pnpm dev`, `pnpm build`, `pnpm lint`). Requires Node.js 20+.
- **Workspace Packages:** Shared packages (`@movie-tracker/types`, `@movie-tracker/utils`, `@movie-tracker/database`, `@movie-tracker/email-templates`) compile to `dist/`. When changing exported types, utils, or database schema, rebuild affected packages (`pnpm build` or `pnpm --filter=<pkg> build`).

---

## 2. Code Style & Linting

Linting and formatting are enforced via **`@antfu/eslint-config`** (see [`eslint.config.js`](eslint.config.js) and [`apps/frontend/eslint.config.js`](apps/frontend/eslint.config.js)):

- **Formatting:** 2-space indentation, double quotes (`"`), no semicolons (`semi: false`).
- **Vue SFC rules:**
  - Strict block order: `<script>` → `<template>` → `<style>`.
  - `vue/max-attributes-per-line`: maximum **1 attribute per line** (both single-line and multi-line tags).
  - Prefer hyphenated attributes in templates (`vue/attribute-hyphenation`).
- **Local Constants (Avoid Single-Use Extraction):**
  - Extract values into file-local constants (e.g., at the top of a Vue component or a NestJS service/module) **only when the constant is actually needed and reused in 2 or more places within the current file**.
  - Do **not** hoist single-use values into local constants — they add unnecessary indirection and make code harder to read without providing reuse value. Keep single-use values inline at the call site.
- **No Destructuring of Object Arguments (Monorepo-Wide):**
  - Across frontend, backend, and shared packages, do **not** destructure object arguments (neither in parameter signatures like `({ userId, id })` nor via `const { userId, id } = args` inside the body) wherever direct property access is possible.
  - Access properties directly on the argument object (`args.userId`, `props.title`, `body.accessLevel`, `params.id`).
- **No Magic Millisecond Math:**
  - Never hardcode millisecond calculations (e.g., `15 * 60 * 1000` or `24 * 60 * 60 * 1000`). Always use `getMillisecondsFromSeconds`, `getMillisecondsFromMins`, `getMillisecondsFromHours`, and `getMillisecondsFromDays` from `@movie-tracker/utils` for TTLs, caches, locks, sessions, and intervals.
- **Shared Types & Validation Limits (`@movie-tracker/types`):**
  - Suffix shared domain interfaces/types with `*Type` (e.g., `MediaListType`, `UserType`) and enums with `*Enum` (e.g., `MediaListAccessLevelEnum`, `UserRoleEnum`).
  - Define shared validation limits (e.g., `MEDIA_LIST_TITLE_MAX_LENGTH_LIMIT`) as `UPPER_SNAKE_CASE` constants in `@movie-tracker/types` and reuse them across both backend Zod DTOs and frontend Yup schemas instead of duplicating numeric literals.
- **Commands:**
  - Run linter across the monorepo: `pnpm lint`
  - Auto-fix formatting/lint issues: `pnpm lint:fix`

---

## 3. Git, Commits & Releases

- **Remote & Default Branch:** Canonical remote is `origin` (`github.com/dapzer/movie-tracker`), default branch is **`master`**.
- **Commit Messages:** Use **Conventional Commits** (`feat(scope): ...`, `fix(scope): ...`, `perf(scope): ...`, `refactor(scope): ...`, `docs(scope): ...`, `chore(scope): ...`). Commits are parsed by `git-cliff` ([`cliff.toml`](cliff.toml)) to generate GitHub Release notes automatically.
- **Releases:** Managed via `pnpm release <patch|minor|major|vX.Y.Z>` ([`scripts/release.sh`](scripts/release.sh)), which creates and pushes an annotated SemVer tag (`vMAJOR.MINOR.PATCH`) from `master` to trigger CI/CD. Add `[rebuild-all]` in the tag message to bypass change detection.

---

## 4. Frontend Development (`apps/frontend` — Nuxt 4 & Vue 3)

### 4.1. Feature-Sliced Design (FSD) Layout

Application source lives under `apps/frontend/app/` using FSD layers (use the `~/` alias for internal imports):

| Layer | Path | Purpose |
| --- | --- | --- |
| **Pages** | `app/pages/` | Nuxt file-based routing (supports route groups like `(dashboard)`, `(legal)`) |
| **Widgets** | `app/widgets/<name>/` | Large self-contained page sections (`ui/`, `model/`, `index.ts`) |
| **Features** | `app/features/<name>/` | User-facing interactions & workflows (`ui/`, `model/`, `index.ts`) |
| **Entities** | `app/entities/<name>/` | Domain UI cards, forms, and display blocks (`ui/`, `model/`, `index.ts`) |
| **Shared** | `app/shared/` | Reusable `ui/Ui*` kit, `composables/`, `styles/`, `utils/`, `constants/`, `types/` |
| **API** | `app/api/<domain>/` | `FetchClient` calls, query keys, API types, TanStack Vue Query hooks |
| **Infrastructure** | `app/layouts/`, `app/middleware/`, `app/plugins/`, `app/locales/` | Layouts, route guards, plugins, i18n dictionaries |

- Expose public symbols from slices (`shared/ui/Ui*`, `entities/*`, `features/*`, `widgets/*`) via an `index.ts` barrel file.

### 4.2. Component Structure & Explicit Imports

- **Auto-imports are DISABLED** (`imports: { autoImport: false }` in [`apps/frontend/nuxt.config.ts`](apps/frontend/nuxt.config.ts)). Always explicitly import:
  - Vue APIs from `"vue"` (`ref`, `computed`, `watch`, etc.)
  - Nuxt composables from `"#imports"` / `"#app"` / `"#components"` (`useI18n`, `useRequestHeaders`, `useRoute`, `Icon`, etc.)
  - Components from their barrel (`~/shared/ui/UiButton`) or explicit `.vue` file path. Only `shared/ui/UiMarkdown` is globally registered.
- **Script Setup & Props:** Always use `<script setup lang="ts">` with explicit TypeScript interfaces for `defineProps<ComponentNameProps>()`, `defineEmits<{ ... }>()`, `defineSlots()`, and `defineModel<T>()` for two-way bindings.
  - Name the props interface `<ComponentName>Props`.
  - **Never destructure `defineProps`** (do not write `const { title } = defineProps<...>()`). Always assign `const props = defineProps<ComponentNameProps>()` (or `withDefaults(...)`) and access fields via `props.*`.
- **Block Order:** Always `<script setup lang="ts">` → `<template>` → `<style module lang="scss">`.
- **Component Stories:** UI kit components can include Histoire stories (`*.story.vue`), previewed with `pnpm --filter=frontend story:dev`.

**Example Component:**

```vue
<script setup lang="ts">
import { computed } from "vue"
import { UiButton } from "~/shared/ui/UiButton"

interface ExampleProps {
  title: string
  disabled?: boolean
}

const props = defineProps<ExampleProps>()
const emit = defineEmits<{
  (event: "confirm"): void
}>()
const isOpen = defineModel<boolean>({ default: false })

const formattedTitle = computed(() => props.title.trim())
</script>

<template>
  <div :class="$style.wrapper">
    <UiButton
      :disabled="props.disabled"
      @click="emit('confirm')"
    >
      {{ formattedTitle }}
    </UiButton>
  </div>
</template>

<style module lang="scss">
.wrapper {
  display: flex;
  gap: 12px;
}
</style>
```

### 4.3. Existing UI Primitives (Reuse Before Creating)

Always check `apps/frontend/app/shared/ui/` before building new UI primitives. Key components include:

- **Confirmations:** `UiConfirmationModal` (`~/shared/ui/UiConfirmationModal`) with `v-model`, `scheme="danger"`, and `@confirm` / `@cancel` emits.
- **Modals & Drawers:** `UiModal` and `UiModalFullscreen` (`~/shared/ui/UiModal`), `UiBottomDrawer` (`~/shared/ui/UiBottomDrawer`, built on `vaul-vue`).
- **Interactive Primitives (built on `reka-ui`):** `UiPopover`, `UiTooltip`, `UiCombobox`, `UiPagination`, `UiSelect`, `UiTabs`, `UiAccordion`, `UiSwitch`, `UiCheckbox`.
- **Typography & Images (Mandatory Primitives):**
  - Always use **`UiTypography`** (`as`, `variant`) for UI text instead of raw `<p>`, `<h1>`–`<h6>`, or `<span>` elements.
  - Always use **`UiImage`** instead of raw `<img>` elements (provides `fallbackSrc`, `@error` fallback handling, `loading="lazy"`, and `decoding="async"`).
- **Layout & Data Display:** `UiContainer`, `UiButton`, `UiInput`, `UiTextarea`, `UiTable`, `UiSkeleton`, `UiStatCard`, `UiTag`, `UiAvatar`.

### 4.4. Forms & Validation (`useForm` + `yup`)

- Use the shared **`useForm`** composable (`~/shared/composables/useForm`) together with **`yup`** validation schemas.
- Bind submissions to a native `<form @submit.prevent="onFormSubmit">`.
- Display submission feedback using `toast.success(...)` / `toast.error(...)` from `vue3-toastify`.

```vue
<script setup lang="ts">
import { useI18n } from "#imports"
import { computed } from "vue"
import { toast } from "vue3-toastify"
import * as yup from "yup"
import { useForm } from "~/shared/composables/useForm"
import { UiInput } from "~/shared/ui/UiInput"

const { t } = useI18n()

const initialValue = computed(() => ({ name: "" }))

const { formValue, onFormSubmit, isFormValueChanged, errors } = useForm({
  initialValue,
  validationSchema: yup.object({
    name: yup.string().trim().min(1, t("errors.required")).max(32),
  }),
  onSubmit: async (values) => {
    try {
      // call mutation
      toast.success(t("toasts.saved"))
    }
    catch {
      toast.error(t("toasts.error"))
    }
  },
})
</script>

<template>
  <form @submit.prevent="onFormSubmit">
    <UiInput
      v-model="formValue.name"
      :error="errors?.name"
    />
  </form>
</template>
```

### 4.5. Iconography

- Always render icons via **`UiIcon`** (`~/shared/ui/UiIcon`), which wraps `@nuxt/icon` in CSS mode and enforces the typed `UiIconName` union.
- Two local custom SVG collections are configured in `nuxt.config.ts`:
  - `icon:*` → `apps/frontend/app/assets/svg/icons/`
  - `svg:*` → `apps/frontend/app/assets/svg/images/`
- When adding a new icon, place the `.svg` file in the appropriate directory and register its name in `UiIconName` inside [`apps/frontend/app/shared/ui/UiIcon/UiIcon.vue`](apps/frontend/app/shared/ui/UiIcon/UiIcon.vue).

### 4.6. Styling (CSS Modules + SCSS)

- **No Tailwind CSS.** Use `<style module lang="scss">` and bind classes with `:class="$style.myClass"`.
- **Design Tokens:** Always use CSS custom properties defined in [`apps/frontend/app/shared/styles/variables.scss`](apps/frontend/app/shared/styles/variables.scss) instead of hardcoded colors/sizes:
  - Colors: `--c-*` (e.g., `--c-main-background`, `--c-card-background`, `--c-text`, `--c-description`, `--c-stroke`, `--c-button-background-primary`)
  - Typography: `--ff-*`, `--fs-*`, `--lh-*`, `--fw-*`
  - Spacing / Radii / Z-index: `--s-*`, `--i-*`
- **Mixins & Breakpoints:** Import mixins with `@use "~/shared/styles/mixins" as *;` (see [`mixins.scss`](apps/frontend/app/shared/styles/mixins.scss) and [`breakpoints.scss`](apps/frontend/app/shared/styles/breakpoints.scss)):
  - Breakpoints: `$bp-sm: 568px`, `$bp-sm-plus: 700px`, `$bp-md: 1024px`, `$bp-lg: 1440px`
  - Media mixins: `mobileDevice()`, `untilMobileDevice()`, `mobilePlusDevice()`, `tabletDevice()`, `desktopDevice()`, `hoverAvailable`
  - Utility mixins: `ellipsisText()`, `multiLineEllipsis($lines)`, `card()`, `input`, `dropdownItem`, `scrollbar()`

### 4.7. API Layer & TanStack Vue Query (SSR-Safe)

Every API domain under `apps/frontend/app/api/<domain>/` follows a 4-file structure:

1. **`<domain>Api.ts`**: Raw HTTP functions using `api` (`FetchClient`) from `~/api/instance` (uses `VITE_API_LOCAL_URL` on server and `VITE_API_URL` on client with `credentials: "include"`).
2. **`<domain>ApiQueryKeys.ts`**: `as const` object defining query and mutation keys (`"<domain>/<action>"`).
3. **`<domain>ApiTypes.ts`**: Endpoint-specific payload/query parameter types (shared domain entities come from `@movie-tracker/types`).
4. **`use<Domain>Api.ts`**: TanStack Vue Query `useQuery` and `useMutation` hooks.

**SSR & Caching Conventions:**
- Always forward cookies on SSR queries via `const headers = useRequestHeaders(["cookie"])` and pass `{ headers }` to the API function.
- For authenticated queries, fail fast on SSR when no `session` cookie is present:
  ```ts
  const headers = useRequestHeaders(["cookie"])
  if (!headers.cookie?.includes("session") && import.meta.server) {
    throw new Error("No session cookie found")
  }
  ```
- Keep cache in sync in `useMutation` `onSuccess` via `queryClient.setQueryData(...)`, `queryClient.invalidateQueries(...)`, or `queryClient.refetchQueries(...)`.
- Check API HTTP errors using `FetchError` and `HttpStatus` from `@movie-tracker/utils` (e.g., `error instanceof FetchError && error.statusCode === HttpStatus.NOT_FOUND`) instead of hardcoded numeric status codes (`404`, `401`, etc.).
- Vue Query SSR dehydration/hydration is configured globally in [`apps/frontend/app/plugins/vue-query.ts`](apps/frontend/app/plugins/vue-query.ts).

### 4.8. Internationalization (`@nuxtjs/i18n`)

- Supported locales: `ru` (default) and `en`, stored in [`apps/frontend/app/locales/ru.ts`](apps/frontend/app/locales/ru.ts) and [`apps/frontend/app/locales/en.ts`](apps/frontend/app/locales/en.ts).
- Always add new user-facing translation keys to **both** `en.ts` and `ru.ts`. Never hardcode user-visible strings in components.

---

## 5. Backend Development (`apps/backend` — NestJS 11 & Drizzle ORM)

### 5.1. Layered Architecture

Backend source lives under `apps/backend/src/` (use the `@/*` path alias → `./src/*`) and follows a strict 3-layer separation:

1. **HTTP Delivery (`src/delivery/http/<domain>/`):**
   - `<domain>.controller.ts` — Thin NestJS controller (global prefix `/api`). Parses params/query/body via DTOs, applies guards, delegates to the service.
   - `<domain>.controller.docs.ts` — Dedicated Swagger/OpenAPI decorator functions (`applyDecorators(...)`) to keep controllers clean.
   - `<domain>.module.ts` — Imports `<Domain>ServiceModule`, declares the controller, and is registered in [`HttpDeliveryModule`](apps/backend/src/delivery/http/httpDelivery.module.ts).
2. **Services (`src/services/<domain>/`):**
   - `<domain>.service.ts` — Business logic, authorization/ownership rules, transaction boundaries, and cross-service orchestration.
   - `<domain>.module.ts` — Binds repository DI symbols (`{ provide: XxxRepositorySymbol, useClass: DrizzleXxxRepository }`), imports needed service modules, and exports `<Domain>Service`.
   - `dto/*.dto.ts` — Request and response Zod DTOs.
3. **Repositories (`src/repositories/<domain>/`):**
   - `<Domain>RepositoryInterface.ts` — Domain persistence contract + DI token (`export const <Domain>RepositorySymbol = Symbol("<Domain>Repository")`).
   - `Drizzle<Domain>Repository.ts` — `@Injectable()` Drizzle implementation injected via `@Inject(<Domain>RepositorySymbol)`. Maps DB rows (`typeof table.$inferSelect`) to `@movie-tracker/types` interfaces via `convertToInterface(...)`.
   - **Pure Data Access (No Business Errors):** Repositories must **not** throw domain/business errors (such as `*NotFoundError`, ownership, or limit errors). Return mapped data or `null`; perform existence checks, authorization, and business rule enforcement exclusively in **services**.
   - **Derive Method Argument Types from the Interface:** Type object parameters in `Drizzle*Repository` methods via `args: Parameters<XxxRepositoryInterface["methodName"]>[0]` instead of duplicating parameter types inline, and access properties directly via `args.*` without destructuring.

### 5.2. Validation & OpenAPI (`nestjs-zod` + Zod v4 + Scalar)

- Global `ZodValidationPipe` is registered in [`main.ts`](apps/backend/src/main.ts).
- Define all request and response DTOs using `createZodDto(schema)` from `nestjs-zod` with Zod v4 (`zod`) and `.meta({ example, ... })` annotations so OpenAPI schemas are generated accurately.
- Reuse shared DTOs and Zod helpers from `src/shared/dto/`:
  - `UuidDto`, `CuidDto`, `PaginationDto`, `PaginatedDto(ItemDto)`, `ErrorResponseDto`
  - `zDateTimeString`, `zBooleanQuery` (`src/shared/dto/zod.utils.ts`)
- OpenAPI documentation is generated via `cleanupOpenApiDoc` and served with Scalar at `/api/docs` (raw spec at `/api/openapi/json`).

```ts
import { MediaListAccessLevelEnum } from "@movie-tracker/types"
import { createZodDto } from "nestjs-zod"
import { z } from "zod"

const createExampleSchema = z.object({
  accessLevel: z.enum(MediaListAccessLevelEnum).meta({
    enum: MediaListAccessLevelEnum,
    example: MediaListAccessLevelEnum.PRIVATE,
  }),
  title: z.string().trim().min(1).max(100).meta({ example: "My Watchlist" }),
})

export class CreateExampleDto extends createZodDto(createExampleSchema) {}
```

### 5.3. Database, Drizzle ORM & Transactions (`packages/database`)

- **Schema & Relations:** Defined in [`packages/database/drizzle/schema.ts`](packages/database/drizzle/schema.ts) and [`packages/database/drizzle/relations.ts`](packages/database/drizzle/relations.ts). Re-exported from `@movie-tracker/database` and `@movie-tracker/database/drizzle`.
- **Migrations:**
  - Generate SQL migration after schema changes: `pnpm --filter=@movie-tracker/database db:generate`
  - Apply migrations locally: `pnpm --filter=@movie-tracker/database migrate` (also runs automatically on `pnpm dev` via `predev`).
- **Querying:** Always access Drizzle via `this.drizzle.client` on injected `DrizzleService`.
- **Transparent Transactions:** Wrap multi-step atomic operations in `this.drizzleService.runInTransaction(async () => { ... })`. [`DrizzleService`](apps/backend/src/services/drizzle/drizzle.service.ts) uses `AsyncLocalStorage`, so all repositories called inside the callback automatically share the active transaction via `this.drizzle.client` without passing a `tx` argument.

### 5.4. Authentication, Sessions & RBAC

- **Sessions:** Cookie-based `express-session` (`session` cookie) stored in PostgreSQL via `DrizzleSessionStore`.
- **Guards & Decorators:**
  - `@UseGuards(AuthGuard)` (`@/services/auth/guards/auth.guard`) — requires authenticated session.
  - `@User()` (`@/services/users/user.decorator`) — extracts current session user as `UserDto` (guarded routes) or `OptionalUserDto` (public/optional-auth routes).
  - `@UseGuards(AuthGuard, RolesGuard)` + `@RolesWithDocs([UserRoleEnum.ADMIN])` (`@/guards/roles.guard`, `@/decorators/rolesWithDocs.decorator`) — restricts route by role and documents required roles in OpenAPI.

### 5.5. Domain Errors & Exception Filters

- Do not throw raw `HttpException` or generic `Error` for expected business errors.
- All domain errors extend the base HTTP-mapped error classes in [`src/shared/errors/core.ts`](apps/backend/src/shared/errors/core.ts) (which extend `CustomError`):
  - `BadArgumentsError` (400), `UnauthorizedError` (401), `ForbiddenError` (403), `NotFoundError` (404), `ConflictError` (409), `UnprocessableError` (422), `TooManyRequestsError` (429), `ExternalServiceError` (502), `InternalError` (500), `NotImplementedError` (501).
- Place domain-specific error subclasses in `src/shared/errors/<domain>.ts`.
- Global exception filters registered in `main.ts`: `AllExceptionsFilter`, `CustomErrorFilter`, `DrizzleClientErrorFilter`.

### 5.6. Caching, Locks, Logging, Tracing & Config

- **Cache & Rate Limiting:** Redis-backed `@nestjs/cache-manager` (`@keyv/redis`, namespace `MT`) and `@nestjs/throttler` (`ThrottlerStorageRedisService`).
- **Distributed Locks (Mandatory on `@Cron`):** Always decorate every `@Cron` job (and concurrency-sensitive methods) with `@Redlock({ key, ttl, ... })` (`@/services/redlock/redlock.decorator`) backed by `redlock-universal` + Redis so scheduled tasks cannot run concurrently across multiple Kubernetes replicas. Pass `ttl` using `getMillisecondsFrom*` helpers from `@movie-tracker/utils`.
- **Logging:** Structured logging with `nestjs-pino` (`private readonly logger = new Logger("MyService")`).
- **Observability:** OpenTelemetry tracing is initialized before any other imports in [`apps/backend/src/main.ts`](apps/backend/src/main.ts) (`import "@/services/opentelemetry"`).
- **Email:** Sent via `@nestjs-modules/mailer`, rendering React Email components from `@movie-tracker/email-templates`.
- **Environment Config:** All backend env vars are validated at startup via Zod in [`apps/backend/src/shared/schemas/envSchema.ts`](apps/backend/src/shared/schemas/envSchema.ts). Update `envSchema.ts` and `.env.example` whenever adding new environment variables.

---

## 6. Build, Local Development & CI/CD

### 6.1. Local Development

```bash
# 1. Start local infrastructure (PostgreSQL, Redis, Adminer)
docker compose -f compose.dev.yaml up -d

# 2. Install dependencies
pnpm i

# 3. Start all apps in dev mode (runs DB migrations first via predev)
pnpm dev

# Useful URLs
# Frontend:     http://localhost:3000
# API Docs:     http://localhost:1337/api/docs
# OpenAPI JSON: http://localhost:1337/api/openapi/json
```

### 6.2. Common Commands

```bash
# Build all workspaces (respecting Turbo dependency graph)
pnpm build

# Lint / auto-fix all workspaces
pnpm lint
pnpm lint:fix

# Database migrations
pnpm --filter=@movie-tracker/database db:generate
pnpm --filter=@movie-tracker/database migrate

# Preview React Email templates (port 3001)
pnpm --filter=@movie-tracker/email-templates dev

# Preview UI component stories (Histoire)
pnpm --filter=frontend story:dev

# Create a SemVer release tag and trigger CI/CD
pnpm release patch # or minor | major | vX.Y.Z (--dry-run supported)
```

### 6.3. CI/CD & Production Deployment

- **Production Release Workflow** ([`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)):
  - Triggered by SemVer tags `vMAJOR.MINOR.PATCH` (or `workflow_dispatch`).
  - Runs [`scripts/detect-changed-apps.sh`](scripts/detect-changed-apps.sh) to detect whether `frontend`, `backend`, and/or `migrations` changed since the previous SemVer tag (changes in `packages/types` or `packages/utils` trigger `frontend` and `backend`; `packages/database/drizzle/migrations` triggers `migrations`; other `packages/database` or `packages/email-templates` changes trigger `backend`).
  - Builds and pushes multi-layer cached Docker images (`apps/frontend/Dockerfile`, `apps/backend/Dockerfile`, `apps/migrations/Dockerfile`) tagged with both `vX.Y.Z` and `latest`.
  - Runs [`scripts/update-k8s-version.sh`](scripts/update-k8s-version.sh) to bump image tags in [`kube/environments/prod/movie-tracker-values.yaml`](kube/environments/prod/movie-tracker-values.yaml) and commits to `master` for Argo CD sync.
  - Generates release notes via `git-cliff` and publishes a GitHub Release.
- **Beta Workflow** ([`.github/workflows/deploy-beta.yml`](.github/workflows/deploy-beta.yml)): builds and pushes `frontend` beta image on pushes to `beta`.

### 6.4. Key Files

| File | Purpose |
| --- | --- |
| `package.json` | Root workspace scripts & pnpm configuration |
| `pnpm-workspace.yaml` | Workspace package globs (`apps/*`, `packages/*`) |
| `turbo.json` | Turborepo task graph and env/cache config |
| `eslint.config.js` | Shared `@antfu/eslint-config` formatting & Vue rules |
| `cliff.toml` | `git-cliff` changelog generation config |
| `compose.dev.yaml` | Local dev infrastructure (Postgres, Redis, Adminer) |
| `apps/frontend/nuxt.config.ts` | Nuxt 4 config (i18n, icons, CSS modules, auto-imports off) |
| `apps/backend/src/main.ts` | NestJS bootstrap (OTel, Pino, Zod pipe, sessions, filters, Scalar) |
| `packages/database/drizzle/schema.ts` | PostgreSQL Drizzle schema |
| `kube/README.md` | Production K3s / Helm / Argo CD / SOPS operations guide |
