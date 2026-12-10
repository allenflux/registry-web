import { Button, Label, TextInput } from 'flowbite-react'
import { useQueryClient } from '@tanstack/react-query'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import {
  type ChangeEvent,
  type ComponentPropsWithoutRef,
  type FormEvent,
  type Ref,
  useEffect,
  useRef,
  useState,
} from 'react'
import { FiArrowLeft, FiClipboard, FiExternalLink, FiUploadCloud } from 'react-icons/fi'
import { Trans } from 'react-i18next'
import type {
  PublishNodeVersion201,
  PublishNodeVersionBody,
} from '@/src/api/generated'
import { NODE_UPLOAD_GUIDE_URL, REGISTRY_SELF_HOSTED } from '@/src/constants'
import { useNextTranslation } from '@/src/hooks/i18n'
import { managementSessionKey, useManagementSession } from '@/src/hooks/useManagementSession'
import { customThemeTextInput } from '@/utils/comfyTheme'
import {
  inspectPublishArchive,
  isRepositoryUrl,
  PublishError,
  type PublishMetadata,
} from '@/utils/publishArchive'

const versionPattern = /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/
const packPattern = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/
const fieldNames = ['name', 'version', 'publisher', 'repository', 'license'] as const

type FieldName = typeof fieldNames[number]
type FieldValue = { value: string; automatic: boolean }

const emptyField: FieldValue = { value: '', automatic: false }
const initialFields: Record<FieldName, FieldValue> = {
  name: emptyField,
  version: emptyField,
  publisher: emptyField,
  repository: emptyField,
  license: emptyField,
}
type Upload = { file: File; url: URL; pin: string; digest: string }
type ArchiveSelection = {
  file: File
  controller: AbortController
  editedFields: Set<FieldName>
}

async function sha256(blob: Blob) {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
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
    throw new PublishError('secureApi')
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
    throw new PublishError('archiveConflict')
  }
  if (response.status === 403 || response.status === 410) {
    throw new PublishError('uploadExpired')
  }
  throw new PublishError('uploadRejected', response.status)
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
  const { t } = useNextTranslation('management')
  const { status } = useManagementSession()

  useEffect(() => {
    if (status === 'anonymous') void router.replace('/manage/login?next=publish')
  }, [router, status])

  if (REGISTRY_SELF_HOSTED && (status === 'authenticated' || status === 'disabled')) {
    return <PublishForm admin={status === 'authenticated'} />
  }

  const message = !REGISTRY_SELF_HOSTED ? t('publish.selfHostedOnly')
    : status === 'error' ? t('login.connectionFailed')
    : t('dashboard.checkingSession')

  return <p className="mx-auto max-w-6xl px-5 py-9 text-gray-300" role="status">{message}</p>
}

function PublishForm({ admin }: { admin: boolean }) {
  const { t } = useNextTranslation('management')
  const queryClient = useQueryClient()
  const [archive, setArchive] = useState<{
    selection: ArchiveSelection
    metadata?: PublishMetadata
  }>()
  const [fields, setFields] = useState(initialFields)
  const [pending, setPending] = useState<Upload>()
  const [published, setPublished] = useState('')
  const [status, setStatus] = useState('')
  const [failure, setFailure] = useState<PublishError>()
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const activeArchive = useRef<ArchiveSelection>()
  const token = useRef<HTMLInputElement>(null)
  const pin = useRef<HTMLTextAreaElement>(null)

  useEffect(() => () => activeArchive.current?.controller.abort(), [])

  async function selectArchive(file: File | undefined) {
    if (lock.current || pending) return
    activeArchive.current?.controller.abort()
    activeArchive.current = undefined
    setArchive(undefined)
    setFailure(undefined)
    setStatus('')
    setPublished('')
    setCopied(false)
    setFields((current) => {
      const next = { ...current }
      for (const field of fieldNames) {
        if (next[field].automatic) next[field] = emptyField
      }
      return next
    })
    if (!file) return

    const selection = {
      file,
      controller: new AbortController(),
      editedFields: new Set<FieldName>(),
    }
    activeArchive.current = selection
    setArchive({ selection })
    setStatus('readingArchive')
    const { signal } = selection.controller
    try {
      const metadata = await inspectPublishArchive(file, signal)
      if (signal.aborted) return
      const match = file.name.match(/^(.+)-(\d+\.\d+\.\d+)\.zip$/i)
      const fallback: Partial<Record<FieldName, string>> = {
        name: match?.[1].toLowerCase(),
        version: match?.[2],
      }
      const suggestions: Record<FieldName, string | undefined> = {
        name: metadata.name,
        version: metadata.version,
        publisher: metadata.publisher,
        repository: metadata.repository,
        license: metadata.license?.file ?? metadata.license?.text,
      }
      setFields((current) => {
        const next = { ...current }
        for (const field of fieldNames) {
          if (selection.editedFields.has(field)) continue
          const value = suggestions[field] ?? (current[field].value ? undefined : fallback[field])
          if (value) next[field] = { value, automatic: true }
        }
        return next
      })
      setArchive({ selection, metadata })
    } catch (error) {
      if (signal.aborted) return
      setFailure(error instanceof PublishError ? error : new PublishError('manifestUnreadable'))
    }
    setStatus('')
  }

  function fieldProps(field: FieldName) {
    return {
      value: fields[field].value,
      onChange(event: ChangeEvent<HTMLInputElement>) {
        const { value } = event.currentTarget
        activeArchive.current?.editedFields.add(field)
        setFields((current) => ({ ...current, [field]: { value, automatic: false } }))
      },
    }
  }

  async function finish(upload: Upload) {
    setStatus('uploading')
    try {
      await uploadArchive(upload)
    } catch (error) {
      if (error instanceof PublishError &&
          (error.messageKey === 'archiveConflict' || error.messageKey === 'uploadExpired')) {
        setPending(undefined)
      }
      throw error
    }
    setPending(undefined)
    setPublished(upload.pin)
    setStatus('published')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (
      !archive?.metadata ||
      archive.selection !== activeArchive.current ||
      lock.current ||
      pending
    ) return
    const { metadata, selection: { file } } = archive
    const publisher = fields.publisher.value.trim()
    const name = fields.name.value.trim().toLowerCase()
    const release = fields.version.value.trim()
    const repository = fields.repository.value.trim()
    const license = fields.license.value.trim()
    const personalAccessToken = token.current?.value.trim()
    lock.current = true
    setBusy(true)
    setStatus('')
    setFailure(undefined)
    setPublished('')
    setCopied(false)
    try {
      if (!window.isSecureContext || !crypto.subtle) {
        throw new PublishError('securePage')
      }
      if (
        !/^[a-z][a-z0-9-]*$/.test(publisher) ||
        !packPattern.test(name) ||
        !versionPattern.test(release)
      ) {
        throw new PublishError('invalidIdentity')
      }
      if (!isRepositoryUrl(repository)) {
        throw new PublishError('invalidRepository')
      }
      if (!license) throw new PublishError('licenseRequired')
      if (!admin && !personalAccessToken) throw new PublishError('tokenRequired')
      const registry = registryBase()
      if (
        (metadata.name && metadata.name !== name) ||
        (metadata.version && metadata.version !== release) ||
        (metadata.publisher && metadata.publisher !== publisher)
      ) {
        throw new PublishError('identityMismatch')
      }
      setStatus('checkingArchive')
      const digest = await sha256(file)
      const declaredLicense = metadata.license
      const payload: Omit<PublishNodeVersionBody, 'personal_access_token'> = {
        node: {
          id: name,
          name,
          repository,
          description: metadata.description,
          license: JSON.stringify(
            (declaredLicense?.file ?? declaredLicense?.text) === license
              ? declaredLicense
              : license === 'LICENSE' ? { file: license } : { text: license }
          ),
        },
        node_version: { version: release, dependencies: metadata.dependencies },
      }
      setStatus('registering')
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
          throw new PublishError(admin ? 'adminRejected' : 'publisherRejected')
        }
        if (response.status === 400 || response.status === 409) {
          throw new PublishError('registrationRejected')
        }
        throw new PublishError('registrationFailed', response.status)
      }
      const created: PublishNodeVersion201 = await response.json()
      if (token.current) token.current.value = ''
      if (!created.signedUrl) {
        throw new PublishError('uploadUrlMissing')
      }
      const url = new URL(created.signedUrl, registry)
      if (
        url.origin !== registry.origin ||
        url.username ||
        url.password ||
        url.hash
      ) {
        throw new PublishError('uploadOrigin')
      }
      const upload = { file, url, pin: `${name}@${release}#${digest}`, digest }
      setPending(upload)
      await finish(upload)
    } catch (error) {
      setStatus('')
      setFailure(error instanceof PublishError ? error : new PublishError('failed'))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  async function retry() {
    if (!pending || lock.current) return
    lock.current = true
    setBusy(true)
    setFailure(undefined)
    try {
      await finish(pending)
    } catch (error) {
      setStatus('')
      setFailure(error instanceof PublishError ? error : new PublishError('uploadFailed'))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-5 py-9 text-white md:px-8 md:py-12">
      <Head>
        <title>{`${t('common.publish')} · Comfy Registry`}</title>
      </Head>
      <header className="mb-7">
        {admin && (
          <Link href="/manage" className="mb-4 inline-flex items-center gap-2 text-sm text-gray-400 hover:text-gray-100">
            <FiArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" /> {t('publish.backToManagement')}
          </Link>
        )}
        <h1 className="text-3xl font-bold tracking-tight">{t('common.publish')}</h1>
        <p className="mt-2 text-sm text-gray-300">
          {t('publish.description')}
        </p>
      </header>
      {!REGISTRY_SELF_HOSTED ? (
        <p className="text-gray-300">{t('publish.selfHostedOnly')}</p>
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
                      {archive?.selection.file.name || t('publish.chooseArchive')}
                    </span>
                    <span className="block text-sm text-gray-300">
                      {t('publish.archiveContents')}
                    </span>
                  </span>
                  <input
                    id="node-archive"
                    className="sr-only"
                    type="file"
                    accept=".zip,application/zip"
                    required
                    onChange={(event) => void selectArchive(event.currentTarget.files?.[0])}
                  />
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <PublishField
                  id="node-pack"
                  label={t('publish.packageName')}
                  placeholder="my-node"
                  {...fieldProps('name')}
                  maxLength={100}
                />
                <PublishField
                  id="node-version"
                  label={t('common.version')}
                  placeholder="1.0.0"
                  {...fieldProps('version')}
                />
                <PublishField
                  id="node-repository"
                  label={t('publish.repository')}
                  {...fieldProps('repository')}
                  type="url"
                  placeholder="https://github.com/your-org/my-node"
                  wide
                />
                <PublishField
                  id="node-license"
                  label={t('publish.license')}
                  {...fieldProps('license')}
                  placeholder={t('publish.licenseExample')}
                  wide
                />
                <PublishField
                  id="node-publisher"
                  label={t('common.publisherId')}
                  {...fieldProps('publisher')}
                  placeholder="allenflux"
                />
                {!admin && (
                  <PublishField
                    id="node-token"
                    label={t('publish.publisherToken')}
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
                disabled={busy || Boolean(pending) || !archive?.metadata}
              >
                {t('common.publish')}
              </Button>
              {pending && (
                <Button
                  type="button"
                  color="gray"
                  disabled={busy}
                  onClick={retry}
                >
                  {t('publish.resumeUpload')}
                </Button>
              )}
              <p className="text-sm text-gray-300" role="status">
                {status && t(`publish.${status}`)}
              </p>
            </div>
            {failure && (
              <p
                className="rounded-lg bg-red-900/40 px-4 py-3 text-sm text-red-200"
                role="alert"
              >
                {t(`publish.${failure.messageKey}`, { status: failure.status })}
              </p>
            )}
          </form>
          <aside className="space-y-4">
            <section className="rounded-xl border border-gray-700 bg-gray-800 p-5">
              <h2 className="font-semibold">{t('publish.imageManifest')}</h2>
              {published ? (
                <>
                  <textarea
                    id="install-pin"
                    aria-label={t('publish.pinnedEntry')}
                    className="mt-3 w-full resize-y rounded-lg border border-gray-600 bg-gray-900 p-3 font-mono text-xs text-white"
                    dir="ltr"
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
                      className="me-2 h-4 w-4"
                      aria-hidden="true"
                    />
                    {t(copied ? 'publish.entryCopied' : 'publish.copyEntry')}
                  </Button>
                </>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-gray-300">
                  <Trans t={t} i18nKey="publish.manifestHelp" components={{ setting: <code dir="ltr" /> }} />
                </p>
              )}
            </section>
            <section className="rounded-xl border border-gray-700 p-5">
              <h2 className="font-semibold">{t('publish.beforePublishing')}</h2>
              <p className="mt-2 text-sm leading-relaxed text-gray-300">
                <Trans t={t} i18nKey="publish.manifestRequirements" components={{ manifest: <code dir="ltr" /> }} />
              </p>
              <a
                href={NODE_UPLOAD_GUIDE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="registry-control mt-4 inline-flex items-center gap-2 rounded text-sm font-medium text-blue-300 hover:text-blue-100 hover:underline"
              >
                {t('header.uploadGuide')}
                <FiExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
              </a>
            </section>
          </aside>
        </div>
      )}
    </section>
  )
}
