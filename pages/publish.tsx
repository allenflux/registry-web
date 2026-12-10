import { Button, Label, TextInput } from 'flowbite-react'
import { useQueryClient } from '@tanstack/react-query'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import {
  type ComponentPropsWithoutRef,
  type FormEvent,
  type Ref,
  useEffect,
  useRef,
  useState,
} from 'react'
import { FiArrowLeft, FiClipboard, FiUploadCloud } from 'react-icons/fi'
import type {
  PublishNodeVersion201,
  PublishNodeVersionBody,
} from '@/src/api/generated'
import { REGISTRY_SELF_HOSTED } from '@/src/constants'
import { managementSessionKey, useManagementSession } from '@/src/hooks/useManagementSession'
import { customThemeTextInput } from '@/utils/comfyTheme'

const versionPattern = /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/
const packPattern = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/
const fileLimit = 512 * 1024 * 1024

type Upload = { file: File; url: URL; pin: string; digest: string }
type ZipEntry = {
  method: number
  compressedSize: number
  size: number
  offset: number
}

async function sha256(blob: Blob) {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
}

async function readManifest(file: File, entry: ZipEntry) {
  // TOML files can include long descriptions. Keep the inline inspection bounded.
  if (entry.size > 128 * 1024 || (entry.method !== 0 && entry.method !== 8))
    return
  const header = new DataView(
    await file.slice(entry.offset, entry.offset + 30).arrayBuffer()
  )
  if (header.byteLength !== 30 || header.getUint32(0, true) !== 0x04034b50) {
    throw new Error('无法读取 ZIP 内的 pyproject.toml。')
  }
  const start =
    entry.offset + 30 + header.getUint16(26, true) + header.getUint16(28, true)
  if (start + entry.compressedSize > file.size) {
    throw new Error('ZIP 内的 pyproject.toml 不完整。')
  }
  const data = file.slice(start, start + entry.compressedSize)
  if (entry.method === 0 && data.size !== entry.size) {
    throw new Error('ZIP 内的 pyproject.toml 大小无效。')
  }
  let stream = data.stream()
  if (entry.method === 8) {
    try {
      stream = stream.pipeThrough(new DecompressionStream('deflate-raw'))
    } catch {
      return
    }
  }
  const reader = stream.getReader()
  const bytes = new Uint8Array(entry.size)
  let used = 0
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    if (used + chunk.value.byteLength > bytes.length) {
      await reader.cancel()
      throw new Error('ZIP 内的 pyproject.toml 大小无效。')
    }
    bytes.set(chunk.value, used)
    used += chunk.value.byteLength
  }
  if (used !== bytes.length) throw new Error('ZIP 内的 pyproject.toml 不完整。')
  // Compare common quoted identity fields. Other TOML syntax can be reviewed in
  // the package's manifest and remains supported by the Registry build tool.
  let table = ''
  const identity: Record<string, string> = {}
  for (const raw of new TextDecoder().decode(bytes).split('\n')) {
    const line = raw.trim()
    if (line.startsWith('['))
      table = line.match(/^\[([^\]]+)\]/)?.[1].trim() ?? ''
    const field = line.match(
      /^(name|version|PublisherId)\s*=\s*(["'])([a-zA-Z0-9._-]+)\2\s*(?:#.*)?$/
    )
    if (!field) continue
    const [, key, , value] = field
    if (
      (table === 'project' && key !== 'PublisherId') ||
      (table === 'tool.comfy' && key === 'PublisherId')
    ) {
      identity[key] = value
    }
  }
  return identity
}

async function checkArchive(file: File) {
  if (!file.name.toLowerCase().endsWith('.zip') || file.size < 22) {
    throw new Error('请选择有效的 ZIP 文件。')
  }
  if (file.size > fileLimit) {
    throw new Error('ZIP 大小超过 512 MiB。')
  }

  // Inspect the central directory so a wrapper folder or an install hook cannot
  // reserve an unusable Registry version. Only the directory is read here.
  const tailStart = Math.max(0, file.size - 65_557)
  const tail = new DataView(await file.slice(tailStart).arrayBuffer())
  let end = tail.byteLength - 22
  while (
    end >= 0 &&
    (tail.getUint32(end, true) !== 0x06054b50 ||
      end + 22 + tail.getUint16(end + 20, true) !== tail.byteLength)
  ) {
    end--
  }
  if (
    end < 0 ||
    tail.getUint16(end + 4, true) ||
    tail.getUint16(end + 6, true)
  ) {
    throw new Error('无法识别 ZIP 的文件目录。')
  }
  const count = tail.getUint16(end + 10, true)
  const length = tail.getUint32(end + 12, true)
  const offset = tail.getUint32(end + 16, true)
  if (length < count * 46 || offset + length > tailStart + end) {
    throw new Error('ZIP 的文件目录不完整。')
  }
  const directory = new DataView(
    await file.slice(offset, offset + length).arrayBuffer()
  )
  const decoder = new TextDecoder()
  const roots = new Set<string>()
  let manifest: ZipEntry | undefined
  for (let index = 0, cursor = 0; index < count; index++) {
    if (
      cursor + 46 > length ||
      directory.getUint32(cursor, true) !== 0x02014b50
    ) {
      throw new Error('ZIP 的文件目录不完整。')
    }
    const nameLength = directory.getUint16(cursor + 28, true)
    const extraLength = directory.getUint16(cursor + 30, true)
    const commentLength = directory.getUint16(cursor + 32, true)
    const next = cursor + 46 + nameLength + extraLength + commentLength
    if (next > length) {
      throw new Error('ZIP 的文件目录不完整。')
    }
    const name = decoder.decode(
      new Uint8Array(directory.buffer, cursor + 46, nameLength)
    )
    if (!name.includes('/')) roots.add(name)
    if (name === 'pyproject.toml') {
      if (manifest || directory.getUint16(cursor + 8, true) & 1) {
        throw new Error('ZIP 必须包含一份未加密的 pyproject.toml。')
      }
      manifest = {
        method: directory.getUint16(cursor + 10, true),
        compressedSize: directory.getUint32(cursor + 20, true),
        size: directory.getUint32(cursor + 24, true),
        offset: directory.getUint32(cursor + 42, true),
      }
    }
    cursor = next
  }
  if (!roots.has('__init__.py') || !manifest) {
    throw new Error('ZIP 根目录必须包含 __init__.py 和 pyproject.toml。')
  }
  if (roots.has('install.py')) {
    throw new Error(
      '请在打包前执行 install.py 的准备步骤，并从 ZIP 中移除该脚本。'
    )
  }
  return readManifest(file, manifest)
}

function registryBase() {
  const registry = new URL(
    process.env.NEXT_PUBLIC_BACKEND_URL || '/',
    location.origin
  )
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(
    registry.hostname
  )
  if (
    (registry.protocol !== 'https:' &&
      !(registry.protocol === 'http:' && loopback)) ||
    registry.username ||
    registry.password ||
    registry.search ||
    registry.hash
  ) {
    throw new Error('Registry API 需要使用 HTTPS，或通过本机 SSH 隧道访问。')
  }
  return registry
}

async function uploadArchive({ file, url, digest }: Upload) {
  const response = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/zip' },
    body: file,
    credentials: 'omit',
    redirect: 'error',
  })
  if (response.ok) return
  if (response.status === 409) {
    // A response may have been interrupted after the upload was committed.
    const downloadUrl = new URL(url.pathname, url.origin)
    const readOptions = {
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
    } as const
    const metadata = await fetch(downloadUrl, { ...readOptions, method: 'HEAD' })
    if (metadata.ok) {
      const storedDigest = metadata.headers.get('X-Checksum-Sha256')
      if (storedDigest === digest) return
      // Older on-disk packages may not have a checksum sidecar.
      if (!storedDigest) {
        const stored = await fetch(downloadUrl, readOptions)
        if (stored.ok && (await sha256(await stored.blob())) === digest) return
      }
    }
    throw new Error('该版本已有内容不同的 ZIP。请用新版本重新构建节点包。')
  }
  if (response.status === 403) {
    throw new Error('当前上传地址已失效。请由管理员检查已登记的版本后再试。')
  }
  throw new Error(
    `ZIP 上传失败（HTTP ${response.status}）。可以继续上传同一个文件。`
  )
}

type FieldProps = ComponentPropsWithoutRef<typeof TextInput> & {
  label: string
  wide?: boolean
  inputRef?: Ref<HTMLInputElement>
}

function PublishField({ label, wide, inputRef, ...input }: FieldProps) {
  return (
    <div className={wide ? 'space-y-1 sm:col-span-2' : 'space-y-1'}>
      <Label htmlFor={input.id} className="text-white" value={label} />
      <TextInput
        {...input}
        theme={customThemeTextInput}
        ref={inputRef}
        required
      />
    </div>
  )
}

export default function PublishPage() {
  const router = useRouter()
  const { status } = useManagementSession()

  useEffect(() => {
    if (status === 'anonymous') void router.replace('/manage/login?next=publish')
  }, [router, status])

  if (REGISTRY_SELF_HOSTED && (status === 'authenticated' || status === 'disabled')) {
    return <PublishForm admin={status === 'authenticated'} />
  }

  const message = !REGISTRY_SELF_HOSTED ? '请在私有 Registry 上打开发布页面。'
    : status === 'error' ? '无法连接管理服务，请检查 Registry API 地址。'
    : '正在检查登录状态…'

  return <p className="mx-auto max-w-6xl px-5 py-9 text-gray-300" role="status">{message}</p>
}

function PublishForm({ admin }: { admin: boolean }) {
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File>()
  const [pack, setPack] = useState('')
  const [version, setVersion] = useState('')
  const [pending, setPending] = useState<Upload>()
  const [published, setPublished] = useState('')
  const [status, setStatus] = useState('')
  const [failure, setFailure] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const token = useRef<HTMLInputElement>(null)
  const pin = useRef<HTMLTextAreaElement>(null)

  async function finish(upload: Upload) {
    setStatus('正在上传 ZIP…')
    await uploadArchive(upload)
    setPending(undefined)
    setPublished(upload.pin)
    setStatus('节点发布成功。')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file || lock.current || pending) return
    const fields = new FormData(event.currentTarget)
    const publisher = String(fields.get('publisher')).trim()
    const name = pack.trim().toLowerCase()
    const release = version.trim()
    const repository = String(fields.get('repository')).trim()
    const license = String(fields.get('license')).trim()
    const personalAccessToken = token.current?.value.trim()
    lock.current = true
    setBusy(true)
    setStatus('')
    setFailure('')
    setPublished('')
    setCopied(false)
    try {
      if (!window.isSecureContext || !crypto.subtle) {
        throw new Error('请通过 HTTPS，或本机 SSH 隧道打开发布页面。')
      }
      if (
        !/^[a-z][a-z0-9-]*$/.test(publisher) ||
        !packPattern.test(name) ||
        !versionPattern.test(release)
      ) {
        throw new Error('请检查发布者 ID、包名和版本。版本示例为 1.0.0。')
      }
      const source = new URL(repository)
      if (
        !['https:', 'http:'].includes(source.protocol) ||
        source.username ||
        source.password
      ) {
        throw new Error('请输入有效的源码地址。')
      }
      if (!license) throw new Error('请输入许可证。')
      if (!admin && !personalAccessToken) throw new Error('请输入发布令牌。')
      const registry = registryBase()
      setStatus('正在检查 ZIP 并计算 SHA-256…')
      const identity = await checkArchive(file)
      if (
        (identity?.name && identity.name.toLowerCase() !== name) ||
        (identity?.version && identity.version !== release) ||
        (identity?.PublisherId && identity.PublisherId !== publisher)
      ) {
        throw new Error(
          '包名、版本或发布者 ID 与 ZIP 内的 pyproject.toml 不一致。'
        )
      }
      const digest = await sha256(file)
      const payload: Omit<PublishNodeVersionBody, 'personal_access_token'> = {
        node: {
          id: name,
          name,
          repository,
          license: JSON.stringify(
            license === 'LICENSE' ? { file: license } : { text: license }
          ),
        },
        node_version: { version: release, dependencies: [] },
      }
      setStatus('正在登记节点版本…')
      const managementPrefix = admin ? '/selfhosted/admin' : ''
      const endpoint = `${registry.href.replace(/\/$/, '')}${managementPrefix}/publishers/${publisher}/nodes/${name}/versions`
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(admin ? payload : { ...payload, personal_access_token: personalAccessToken }),
        credentials: admin ? 'same-origin' : 'omit',
        redirect: 'error',
      })
      if (response.status !== 201) {
        if (response.status === 401 || response.status === 403) {
          if (admin && response.status === 401) {
            void queryClient.invalidateQueries({ queryKey: managementSessionKey })
          }
          throw new Error(admin ? '无法验证管理会话或发布者权限，请检查登录状态。' : '发布令牌无效，或发布者没有权限发布此节点。')
        }
        if (response.status === 400 || response.status === 409) {
          throw new Error('无法登记版本。请检查包信息和版本是否已经存在。')
        }
        throw new Error(`登记节点版本失败（HTTP ${response.status}）。`)
      }
      const created: PublishNodeVersion201 = await response.json()
      if (token.current) token.current.value = ''
      if (!created.signedUrl) {
        throw new Error('Registry 未提供 ZIP 上传地址。')
      }
      const url = new URL(created.signedUrl, registry)
      if (
        url.origin !== registry.origin ||
        url.username ||
        url.password ||
        url.hash
      ) {
        throw new Error(
          'Registry 返回了不同来源的上传地址。请检查制品地址配置。'
        )
      }
      const upload = { file, url, pin: `${name}@${release}#${digest}`, digest }
      setPending(upload)
      await finish(upload)
    } catch (error) {
      setStatus('')
      setFailure(error instanceof Error ? error.message : '发布失败。')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  async function retry() {
    if (!pending || lock.current) return
    lock.current = true
    setBusy(true)
    setFailure('')
    try {
      await finish(pending)
    } catch (error) {
      setStatus('')
      setFailure(error instanceof Error ? error.message : '上传失败。')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-5 py-9 text-white md:px-8 md:py-12">
      <Head>
        <title>发布节点 · Comfy Registry</title>
      </Head>
      <header className="mb-7">
        {admin && (
          <Link href="/manage" className="mb-4 inline-flex items-center gap-2 text-sm text-gray-400 hover:text-gray-100">
            <FiArrowLeft className="h-4 w-4" aria-hidden="true" /> 返回管理
          </Link>
        )}
        <h1 className="text-3xl font-bold tracking-tight">发布节点</h1>
        <p className="mt-2 text-sm text-gray-300">
          上传节点 ZIP，生成可用于 ComfyUI 镜像构建的固定版本条目。
        </p>
      </header>
      {!REGISTRY_SELF_HOSTED ? (
        <p className="text-gray-300">请在私有 Registry 上打开发布页面。</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(230px,300px)]">
          <form
            onSubmit={submit}
            method="post"
            className="space-y-6 rounded-xl border border-gray-700 bg-gray-800 p-5 md:p-7"
          >
            <fieldset className="space-y-5" disabled={busy || Boolean(pending)}>
              <div className="relative">
                <label
                  htmlFor="node-archive"
                  className="flex min-w-0 cursor-pointer items-center gap-4 rounded-xl border border-dashed border-gray-500 bg-gray-900 p-4 hover:border-gray-300 focus-within:outline focus-within:outline-2 focus-within:outline-blue-400"
                >
                  <span className="shrink-0 rounded-lg border border-blue-400/20 bg-blue-500/10 p-2.5 text-blue-300">
                    <FiUploadCloud className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">
                      {file?.name || '选择节点 ZIP'}
                    </span>
                    <span className="block text-sm text-gray-300">
                      根目录需要包含 __init__.py 和 pyproject.toml
                    </span>
                  </span>
                  <input
                    id="node-archive"
                    className="sr-only"
                    type="file"
                    accept=".zip,application/zip"
                    required
                    onChange={(event) => {
                      const selected = event.currentTarget.files?.[0]
                      setFile(selected)
                      setStatus('')
                      setFailure('')
                      const match = selected?.name.match(
                        /^(.+)-(\d+\.\d+\.\d+)\.zip$/i
                      )
                      if (match) {
                        setPack(match[1].toLowerCase())
                        setVersion(match[2])
                      }
                    }}
                  />
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <PublishField
                  id="node-pack"
                  label="包名"
                  placeholder="my-node"
                  value={pack}
                  onChange={(event) => setPack(event.target.value)}
                  maxLength={100}
                />
                <PublishField
                  id="node-version"
                  label="版本"
                  placeholder="1.0.0"
                  value={version}
                  onChange={(event) => setVersion(event.target.value)}
                />
                <PublishField
                  id="node-repository"
                  label="源码地址"
                  name="repository"
                  type="url"
                  placeholder="https://github.com/your-org/my-node"
                  wide
                />
                <PublishField
                  id="node-license"
                  label="许可证"
                  name="license"
                  placeholder="MIT 或 LICENSE"
                  wide
                />
                <PublishField
                  id="node-publisher"
                  label="发布者 ID"
                  name="publisher"
                  placeholder="例如 allenflux"
                />
                {!admin && (
                  <PublishField
                    id="node-token"
                    label="发布令牌"
                    inputRef={token}
                    type="password"
                    autoComplete="off"
                  />
                )}
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center gap-3 border-t border-gray-700 pt-5">
              <Button
                type="submit"
                color="blue"
                disabled={busy || Boolean(pending)}
              >
                发布节点
              </Button>
              {pending && (
                <Button
                  type="button"
                  color="gray"
                  disabled={busy}
                  onClick={retry}
                >
                  继续上传
                </Button>
              )}
              <p className="text-sm text-gray-300" role="status">
                {status}
              </p>
            </div>
            {failure && (
              <p
                className="rounded-lg bg-red-900/40 px-4 py-3 text-sm text-red-200"
                role="alert"
              >
                {failure}
              </p>
            )}
          </form>
          <aside className="space-y-4">
            <section className="rounded-xl border border-gray-700 bg-gray-800 p-5">
              <h2 className="font-semibold">镜像安装清单</h2>
              {published ? (
                <>
                  <textarea
                    id="install-pin"
                    aria-label="预装条目"
                    className="mt-3 w-full resize-y rounded-lg border border-gray-600 bg-gray-900 p-3 font-mono text-xs text-white"
                    rows={4}
                    readOnly
                    ref={pin}
                    value={published}
                  />
                  <Button
                    size="sm"
                    color="gray"
                    type="button"
                    className="mt-2"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(published)
                        setCopied(true)
                      } catch {
                        pin.current?.select()
                      }
                    }}
                  >
                    <FiClipboard
                      className="mr-2 h-4 w-4"
                      aria-hidden="true"
                    />
                    {copied ? '已复制' : '复制条目'}
                  </Button>
                </>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-gray-300">
                  发布成功后，把生成的条目加到 <code>COMFY_NODE_PACKS</code>。
                </p>
              )}
            </section>
            <section className="rounded-xl border border-gray-700 p-5">
              <h2 className="font-semibold">发布前确认</h2>
              <p className="mt-2 text-sm leading-relaxed text-gray-300">
                包名、版本和发布者 ID 要与 ZIP 内的 <code>pyproject.toml</code>{' '}
                一致。更新已有节点时请使用新版本。
              </p>
            </section>
          </aside>
        </div>
      )}
    </section>
  )
}
