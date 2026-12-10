import {
  BlobReader,
  ERR_BAD_FORMAT,
  ERR_CENTRAL_DIRECTORY_NOT_FOUND,
  ERR_EOCDR_NOT_FOUND,
  ERR_INVALID_UNCOMPRESSED_SIZE,
  ZipReader,
  type FileEntry,
} from '@zip.js/zip.js'
import { parse, type TomlTable, type TomlValue } from 'smol-toml'

const archiveLimit = 512 * 1024 * 1024
const directoryLimit = 8 * 1024 * 1024
const manifestLimit = 128 * 1024
const repositoryLabels = [
  'repository',
  'repositoryurl',
  'sourcerepository',
  'sourcecode',
  'source',
  'sourceurl',
  'github',
  'gitlab',
  'bitbucket',
  'codeberg',
]

export class PublishError extends Error {
  constructor(readonly messageKey: string, readonly status?: number) {
    super(messageKey)
  }
}

type ManifestLicense = { file: string; text?: never } | { text: string; file?: never }

export type PublishMetadata = {
  name?: string
  version?: string
  publisher?: string
  repository?: string
  license?: ManifestLicense
  description?: string
  dependencies: string[]
}

class BoundedArchiveReader extends BlobReader {
  constructor(file: File, private readonly signal: AbortSignal) {
    super(file)
  }

  override async readUint8Array(offset: number, length: number) {
    this.signal.throwIfAborted()
    // zip.js reads the directory in one slice. Limit the allocation even if its
    // size is taken from corrupt headers or the archive uses ZIP64.
    if (length > directoryLimit) throw new PublishError('zipDirectoryTooLarge')
    const bytes = await super.readUint8Array(offset, length)
    this.signal.throwIfAborted()
    return bytes
  }
}

function table(value: TomlValue | undefined): TomlTable | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as TomlTable
  }
}

function string(value: TomlValue | undefined) {
  return typeof value === 'string' ? value.trim() || undefined : undefined
}

export function isRepositoryUrl(value: string) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
  } catch {
    return false
  }
}

function manifestRepository(urls: TomlTable | undefined) {
  const candidates = new Map<string, string>()
  for (const [key, value] of Object.entries(urls ?? {})) {
    const url = string(value)
    if (url && isRepositoryUrl(url)) {
      candidates.set(key.toLowerCase().replace(/[^a-z]/g, ''), url)
    }
  }
  for (const label of repositoryLabels) {
    const candidate = candidates.get(label)
    if (candidate) return candidate
  }
}

function manifestLicense(value: TomlValue | undefined): ManifestLicense | undefined {
  const license = table(value)
  const file = string(license?.file)
  if (file) return { file }
  const text = string(license?.text) ?? string(value)
  if (text) return { text }
}

async function readManifest(entry: FileEntry, signal: AbortSignal): Promise<PublishMetadata> {
  if (entry.uncompressedSize > manifestLimit || entry.compressedSize > 2 * manifestLimit) {
    throw new PublishError('manifestTooLarge')
  }
  let bytes: ArrayBuffer
  try {
    // zip.js limits output to the checked size and verifies the local header
    // and checksum while extracting only this entry.
    bytes = await entry.arrayBuffer({
      checkCrc32: true,
      strictness: 'strict',
      useWebWorkers: false,
      signal,
    })
  } catch (error) {
    if (error instanceof PublishError) throw error
    throw new PublishError(
      error instanceof Error && error.message === ERR_INVALID_UNCOMPRESSED_SIZE
        ? 'manifestSizeInvalid'
        : 'manifestUnreadable'
    )
  }

  let manifest: TomlTable
  try {
    manifest = parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new PublishError('invalidManifest')
  }
  const project = table(manifest.project)
  const comfy = table(table(manifest.tool)?.comfy)
  const dependencies = project?.dependencies
  return {
    name: string(project?.name)?.toLowerCase(),
    version: string(project?.version),
    publisher: string(comfy?.PublisherId),
    repository: manifestRepository(table(project?.urls)),
    license: manifestLicense(project?.license),
    description: string(project?.description),
    dependencies: Array.isArray(dependencies)
      ? dependencies.map(string).filter((dependency): dependency is string => Boolean(dependency))
      : [],
  }
}

export async function inspectPublishArchive(file: File, signal: AbortSignal) {
  if (!file.name.toLowerCase().endsWith('.zip') || file.size < 22) {
    throw new PublishError('invalidZip')
  }
  if (file.size > archiveLimit) throw new PublishError('zipTooLarge')

  const zip = new ZipReader(new BoundedArchiveReader(file, signal), {
    maxAppendedDataSize: 0,
  })
  const decoder = new TextDecoder()
  let manifest: FileEntry | undefined
  let hasInit = false
  try {
    for await (const entry of zip.getEntriesGenerator()) {
      signal.throwIfAborted()
      const name = decoder.decode(entry.rawFilename)
      if (name === 'install.py') throw new PublishError('installScript')
      if (name === '__init__.py' && !entry.directory && !entry.symlink) hasInit = true
      if (name === 'pyproject.toml') {
        if (manifest || entry.directory || entry.encrypted || entry.symlink) {
          throw new PublishError('oneUnencryptedManifest')
        }
        manifest = entry
      }
    }
    if (!hasInit || !manifest) throw new PublishError('archiveContents')
    return await readManifest(manifest, signal)
  } catch (error) {
    if (error instanceof PublishError) throw error
    const message = error instanceof Error ? error.message : ''
    throw new PublishError(
      [ERR_BAD_FORMAT, ERR_EOCDR_NOT_FOUND, ERR_CENTRAL_DIRECTORY_NOT_FOUND].includes(message)
        ? 'zipDirectoryMissing'
        : 'zipDirectoryInvalid'
    )
  } finally {
    await zip.close()
  }
}
