# Comfy Registry Frontend

The frontend React App for [Comfy Registry](https://registry.comfy.org/).

Registry React Frontend [Github](https://github.com/Comfy-Org/registry-web)

Registry CLI [Github](https://github.com/yoland68/comfy-cli)

## Getting Started

### Set up IDE

#### VSCode

Install [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode) + [Eslint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) extensions.

`.vscode/settings.json` is set up in the workspace to lint + format code on save.

### Local Development

Run the development server

```bash
git checkout dev
curl -fsSL https://bun.sh/install | bash
bun install
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

### 自托管 Registry

自托管模式从 Go Registry 读取节点目录、关键词搜索和分页结果。访客可直接浏览 `/ui`。启用后端的 `REGISTRY_ADMIN_KEY` 后，通过 `/ui/manage/login` 登录进入管理页。管理页支持发布 ZIP、删除版本、下架节点包和搜索本实例的 API 参考。发布成功后可复制 `包名@版本#SHA256`，加入 ComfyUI 的预装清单。未启用管理登录的实例仍可通过 `/ui/publish` 使用发布者令牌。

管理密钥只配置在 Go Registry 服务端。管理页面与 API 使用同一个来源。软删除保留已存储的 ZIP。

构建前端时指定对外可访问的 Registry API 地址。反向代理把 `/ui` 和它的子路径交给前端，其余请求交给 Go Registry，这样网页、API 和签名上传地址使用同一个 HTTPS 来源。

```sh
NEXT_PUBLIC_BACKEND_URL=https://registry.example.com \
  docker compose -f compose.selfhosted.yml up --build -d --wait
```

前端默认监听 `127.0.0.1:18085`。直接运行 Next.js 时，设置 `NEXT_PUBLIC_REGISTRY_SELF_HOSTED=true`、`NEXT_PUBLIC_REGISTRY_BASE_PATH=/ui` 和同一个 `NEXT_PUBLIC_BACKEND_URL`。

### GitHub OAuth App Setup

For features that require GitHub authentication (like node claiming), you'll need to set up a GitHub OAuth App. See [docs/github-app.md](docs/github-app.md) for detailed setup instructions.

### Storybook

We use Storybook for component development and documentation. To run Storybook:

```bash
pnpm run storybook
```

Open [http://localhost:6006](http://localhost:6006) to view the component library. Storybook allows you to:

- View and interact with components in isolation
- Test different component states and variations
- See documentation for components
- Develop UI components in isolation without running the full app

#### Visual Testing with Chromatic

We use Chromatic for visual testing and UI reviews:

```bash
# Make sure to set your project token
export CHROMATIC_PROJECT_TOKEN=your_token
pnpm run chromatic
```

See [docs/chromatic-setup.md](docs/chromatic-setup.md) for more details on our Chromatic CI/CD integration.

### Workflows & Automation

#### Update PR Branches

We provide a GitHub Actions workflow to automatically update open PR branches with the latest changes from `main`. This is useful for:

- Keeping long-running PRs up-to-date
- Reducing merge conflicts
- Repository maintenance

See [docs/update-pr-branches.md](docs/update-pr-branches.md) for detailed usage instructions.

### Generate Code Stub based on OpenAPI Spec

Start the dev server.

Currently, the Orval spec is in `orval.config.js`. It points to the OpenAPI spec in your localhost server. This can be changed to staging or prod.

```sh
npx orval
```

This generates react queries that you can use in your Components.

### Deployments

#### Production

Make a PR to the `main` branch. Once merged, Vercel will deploy to https://comfyregistry.org

### CORS

To enable CORS on the google cloud storage bucket, reference the `cors.json` file. More info [here](https://cloud.google.com/storage/docs/cross-origin#cors-components).

`gcloud storage buckets update gs://comfy-registry --cors-file=cors.json`
