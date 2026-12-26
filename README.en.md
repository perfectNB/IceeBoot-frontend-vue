# IceeBoot admin console

[简体中文](README.md) · **English**

The Vue 3 console gives applicants a place to submit and track approvals and gives administrators control over access, integrations and agents. Developers can explore the same screens with local mock data, then connect the Java service to test live behavior.

[Run the demo](#mock-start) · [Connect the backend](#live-start) · [Add a protected menu with AI](#ai-menu) · [Configure an agent and sandbox](#sandbox-start) · [Memory, schedules and approvals](#console-workflows) · [Project handbook, Chinese](https://gitee.com/woshinibaba438cnmlgb/iceeboot-document/blob/main/README.md)

![IceeBoot home page](docs/screenshots/home.png)

<a id="mock-start"></a>

## Sign in to the local demo

Run the following commands from the frontend repository with a Node version matching `^20.19.0 || >=22.12.0`.

```bash
npm ci
npm run dev:mock
```

Open the URL printed by Vite (normally http://localhost:4396), click **Sign in**, and enter the demo credentials `admin` / `111111`. Start with the dashboard, then explore agents or workflows. Mock data is local to the demo, and some edits reset on reload. Real sandbox execution, payments and message delivery require backend services.

![Account sign-in](docs/screenshots/login.png)

<a id="live-start"></a>

## Connect to a real backend

1. Use the [backend setup](https://github.com/perfectNB/IceeBoot-backend-java/blob/master/README.en.md#database-setup) to initialize a dedicated MySQL development database, configure Redis and start Java.
2. Stop the mock server. Put the following values in the frontend's `.env.local`, then run `npm run dev`. Match the port and prefix to the deployment.
3. Sign in with an enabled database account. Inspect `GET /iceeboot/api/v1/menus/user` in the browser network panel and compare the returned menus to the sidebar. Keep database passwords and provider keys on the server; frontend environment values are visible to the browser.

```dotenv
VITE_APP_BASE_API=http://localhost:9000/iceeboot
VITE_USE_MOCK=false
```

![API base URL and menu request](docs/screenshots/frontend-api-en.png)

<a id="ai-menu"></a>

## Add a menu and API permissions with an AI coding assistant

When connected to the backend, the frontend receives the signed-in user's menus and loads the corresponding Vue components from [src/pages](src/pages). This example adds a read-only **Inspection records** page under **System management**. Open both repositories in the same workspace. In the prompt below, replace `<inspection-role-code>` with the code of the role you created for inspectors in **Role management (角色管理)**. Then give the prompt to your coding assistant.

```text
Read AGENTS.md in both repositories. Follow the existing System management
pages and backend dynamic permission mappings. Add a read-only Inspection
records page for <inspection-role-code>. Before implementing it, list
the files, menu entries, and permission mappings you plan to change.

1. Put the page under System management (系统管理). Use InspectionRecords
   as the route name and component name, /admin/system/inspection-records
   as the route path, and src/pages/admin/system/InspectionRecords.vue
   as the page file.
2. Look for an existing inspection list endpoint. If it is missing, add
   one using the project's pagination conventions. Use system:inspection:view
   for page access and system:inspection:list:api for GET /v1/inspections.
   Wrap GET /api/v1/inspections in src/api. On the backend, use
   @RequirePermission(dynamic = true).
3. Add and register a versioned migration that is safe to rerun. Register
   the menu, permissions, and role associations. Resolve records by parent
   menu, route name, and permission code. Preserve existing grants and grant
   the new read-only capabilities only to the specified role. Update the API
   permission catalog and the relevant tests.
4. Update the frontend mock menus, role permissions, and list data so
   dev:mock also works. Verify the result against a local development
   database with both an authorized and an unauthorized account. Report
   what each account could see and whether the API allowed the request.
```

After applying the code and migration, sign in to the development environment and check the result in these three places. The screenshots use the existing **User management (用户管理)** page and its list endpoint as examples.

1. **System management → Menu management (系统管理 → 菜单管理).** Check the parent menu, title, route name, path, and component. For the new page, use `InspectionRecords` to match `src/pages/admin/system/InspectionRecords.vue`. Match the capitalization and omit the `.vue` extension.

   ![Menu editor showing the parent menu, display title, route name, page path, and component](docs/screenshots/menu-editor.png)

2. **System management → Permission management (系统管理 → 权限管理).** Find the list permission, set its type to **API (接口)**, and check the permission code, HTTP method, and controller path. The screenshot shows `GET /v1/users` with `system:user:list:api`. For inspections, use `GET /v1/inspections` and `system:inspection:list:api`.

   ![API permission editor showing the permission code, API type, controller path, and HTTP method](docs/screenshots/permission-editor.png)

3. **System management → Role management (系统管理 → 角色管理).** In the target role's row, click **Menus (菜单)**, select the parent menu and page, and click **Save menus (保存菜单)**.

   ![Role menu tree for granting access to a parent menu and page](docs/screenshots/role-menus.png)

   In the same role's row, click **Permissions (权限)**, select the page-view and list permissions, and click **Save permissions (保存权限)**. Sign in again with an inspector account and check that the page opens and shows records. Verify that an unauthorized account receives an access denial when calling the same endpoint directly. Include ordinary roles in this test because a super administrator has all permissions.

   ![Role permission tree for granting page and API actions independently of menu access](docs/screenshots/role-permissions.png)

| Symptom | What to check |
| --- | --- |
| The menu is missing from the sidebar | Inspect the response to `GET /api/v1/menus/user`. Check the role's grants for both the parent menu and the page. |
| The menu opens a blank page | Look for “未找到菜单组件” (menu component not found) in the browser console. Check the component name, capitalization, and file location. |
| The page opens but the query is denied | Check the role's list API permission, HTTP method, and path pattern. |

See the [backend menu configuration guide](https://github.com/perfectNB/IceeBoot-backend-java/blob/master/README.en.md#ai-menu) for the migration and verification steps.

<a id="sandbox-start"></a>

## Configure an agent that can process a file

**Version check.** Provider selection requires a backend containing migration V036 and a frontend with the provider selector. Earlier releases use the Alibaba Cloud E2B connection.

| Step | Where to go | What to verify |
| --- | --- | --- |
| 1. Connect a model | Model connections → create. Choose the protocol, model ID, base URL and credential. | Enable and test it. Live mode sends a model request. |
| 2. Register the runtime | Sandbox templates → create. Choose Alibaba Cloud E2B or an E2B-compatible service, enter its template ID and lifetime, and enable it. | Confirm the provider in the list. Each connection has its own server-side endpoint, domain and key. |
| 3. Configure the agent | Select the model and sandbox template, write instructions and attach skills, tools, MCP tools or a retrieval service as needed. | Save the draft and run the skills and environment preflight. |
| 4. Publish and verify | Publish, open a fresh session, upload a sample CSV and request a processed file. | Follow the run ID, inspect model and tool steps, and download the result. |

Agents in the same deployment can use templates from different providers. The local template code identifies a console record; the provider template ID identifies the remote runtime. Publish a new agent release after changing its template. [Backend connection settings](https://github.com/perfectNB/IceeBoot-backend-java/blob/master/README.en.md#e2b-setup)

![Model connection settings](docs/screenshots/model-connection.png)

![Provider and sandbox template settings](docs/screenshots/sandbox-template.png)

![Bind the registered sandbox template](docs/screenshots/agent-sandbox.png)

<a id="console-workflows"></a>

## Memory, schedules and business workflows

**Who owns a preference?** Configure an agent's private profiles and shared experience in its memory settings. The separate General profiles menu manages common fields and shows values for one user at a time. An agent needs a sharing grant to read a user's shared fields. [Memory guide, Chinese](https://gitee.com/woshinibaba438cnmlgb/iceeboot-document/blob/main/doc/ai/memory.md)

![General profiles grouped by user](docs/screenshots/profiles.png)

**Scheduled runs.** Open Schedules from the agents list. Choose a published agent, prompt, frequency and time zone. Each trigger uses the latest release. Check trigger history for a run, skip or failure. The separate system-task screen schedules deployed Java jobs.

**Approvals.** An administrator designs fields, branches, applicant roles and reviewers, then publishes the template. Applicants submit it from Launch approval and track it in My applications. Reviewers process assigned work in My approvals.

![Agent schedules](docs/screenshots/schedules.png)

![Published expense template in the demo](docs/screenshots/launch.png)

| Other modules | How to use them |
| --- | --- |
| Files and notifications | Configure OSS, email and SMS providers. Verify a file round trip and deliveries to test recipients. |
| Payments | Select a channel in Payment configuration. Trace receipt and entitlement delivery by merchant order number. |
| Monitoring | Inspect logs, Redis keys and task status. Use API documentation to verify live request parameters. |
| Code generation | Enter fields and output options, then preview Vue or generic Java templates. Align pagination, batch deletion and permissions with the real backend before integration. |

### Verify memory across sessions

Start with a published text agent connected to a model. This example uses chat and the database and can run with the sandbox disabled. In **Configure → Long-term memory → Agent-specific profile**, enable extraction, add a text field named `city`, and ask the agent to record the user's current city only when the user states it explicitly. Choose a retention period, save the policy and publish the agent.

![Choosing a retention period for the city field](docs/screenshots/retention-policy.png)

1. Start a new session with a test account and say “Please remember that I live in Hangzhou.” Check the receipt below the reply. A write receipt confirms that the server recorded the change. If background extraction is queued, wait for completion.
2. Start another session with the same account and agent. Ask “Which city do I live in?” Check the answer, the recall receipt and the version beside the session title. If there was no write receipt, check the field, extraction rule and release used by the earlier session.
3. As an authorized administrator, open **User memory** on the agent row. Search by account, nickname or user ID. Each page contains up to 20 users. Expanding a user loads their details. To try related entities, enable the feature and publish, then tell the agent “My daughter Xiaohe lives in Chengdu” and “My daughter Xiaohe also goes by Guoguo.” Ask for her city using the alias.

![A write followed by a recall, with the pinned and latest release visible in the header](docs/screenshots/conversation-receipts.png)

![Inspecting a user's own city and a related person's city and alias](docs/screenshots/user-entities.png)

These screenshots use local demonstration data. Expired fields are excluded from recall. A user can correct a value with `/correct city Suzhou` or forget it with `/forget city`. An approved piece of shared experience can be promoted to a knowledge draft. Publishing makes it available for recall by that agent.

[Frontend implementation and integration guide (Chinese)](docs/development.md)

## Frontend architecture

Pages call domain-specific methods from `src/api`. In live mode, the shared HTTP layer attaches credentials, refreshes tokens, and handles API errors. Modules with mock support use local services in demo mode, so both modes share the same forms, queries, and pagination.

```text
Home / Sign-in / Admin pages
        │
        ├── Vue Router + Pinia     Route guards, session, menus, and action permissions
        └── src/api               API methods and types organized by domain
              ├── src/utils/request.ts → Java REST API / SSE
              └── src/mock             → Demo services and sample data
```

| Path | What you will find |
| --- | --- |
| [src/pages](src/pages) · [src/layouts](src/layouts) | Home, admin layouts, and business pages. Approval pages live in `src/pages/admin/workflow`. |
| [src/components](src/components) · [src/styles](src/styles) | Shared forms, the sign-in dialog, brand animations, and themes. Animations respect the system's reduced-motion preference. |
| [src/router](src/router) · [src/stores](src/stores) | Page registration, navigation guards, the signed-in user, and menu state. The backend enforces authorization for each action. |
| [src/api](src/api) · [src/types](src/types) | Backend paths, request parameters, response types, and pagination contracts. |
| [src/mock](src/mock) · [tests](tests) | Demo data, behavior corresponding to live endpoints, and regression tests for permissions, pagination, and state changes. |
| [src/locales](src/locales) | Chinese and English labels, form hints, buttons, and status messages. |

## Verify and deploy

| Command | Result |
| --- | --- |
| `npm run type-check` | Type-check TypeScript and Vue templates. |
| `sh scripts/verify.sh` | Run API and mock tests, ESLint, type checking, and the production build. |
| `npm run build` / `npm run build:mock` | Build static files for the live backend or the standalone demo in `dist/`. |
| `npm run preview` | Serve the most recent build locally. |

The landing page and administration area share a documentation URL. For self-hosted documentation, set `VITE_DOCS_URL` at build time, for example to `/document/index.html`.

Production builds use the same-origin `/iceeboot` API base by default. The student CRUD example runs in mock mode. Set `VITE_STUDENT_EXAMPLE_API=true` to enable the example with a deployed student API. Set `VITE_CONSOLE_PROTECTION=true` to enable production console restrictions.

Accounts that edit role grants need access to the current grant IDs. Before saving, the editor reads `GET /api/v1/role-menus/role/{roleId}/menus` or `GET /api/v1/role-permissions/role/{roleId}/permissions` to retain grants outside the visible tree.

Set `VITE_APP_BASE_API` in the build environment before building for production. Serve `dist/` as the site root. Vue Router uses history mode, so configure the web server to return `index.html` when a user directly opens or refreshes an `/admin/…` page. If the API uses the same domain, match the API reverse proxy route before applying the page fallback.

When extending an API, update the live request, its mock service, and the tests together. Verify the total count and pagination after permission filtering. If users see different menus or actions than expected, check their role's menu grants first, then the API permissions for the affected actions.

Database initialization, environment variables, and API documentation are covered in the [IceeBoot backend README](https://github.com/perfectNB/IceeBoot-backend-java/blob/master/README.en.md).
