import { useQuery } from '@tanstack/react-query'
import { Spinner } from 'flowbite-react'
import { useId, useState } from 'react'
import { HiChevronDown, HiOutlineCube } from 'react-icons/hi'
import { z } from 'zod'
import { customInstance } from '@/src/api/mutator/axios-instance'
import { useNextTranslation } from '@/src/hooks/i18n'

const nodeListSchema = z.object({
  indexed: z.boolean(),
  nodes: z.array(
    z.object({
      id: z.string(),
      name: z.string().optional(),
      category: z.string().optional(),
      schema: z.record(z.unknown()).optional(),
    })
  ),
})

type NodeDefinition = z.infer<typeof nodeListSchema>['nodes'][number]
type NamedValues = Record<string, unknown>

const disclosureClass =
  'cursor-pointer list-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400 [&::-webkit-details-marker]:hidden'

function asRecord(value: unknown): NamedValues | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as NamedValues)
    : undefined
}

function textValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function jsonValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : JSON.stringify(value)
}

function InputFields({ schema }: { schema: NamedValues }) {
  const { t } = useNextTranslation()
  const inputs = asRecord(schema.input)
  const order = asRecord(schema.input_order)
  const labels = {
    required: t('Required inputs'),
    optional: t('Optional inputs'),
    hidden: t('Hidden inputs'),
  }
  const groups = Object.entries(labels).flatMap(([key, label]) => {
    const values = asRecord(inputs?.[key])
    if (!values || Object.keys(values).length === 0) return []
    const preferred = order?.[key]
    const names = Array.isArray(preferred)
      ? preferred.filter(
          (name): name is string =>
            typeof name === 'string' &&
            Object.prototype.hasOwnProperty.call(values, name)
        )
      : []
    return [
      {
        key,
        label,
        values,
        names: [...new Set([...names, ...Object.keys(values)])],
      },
    ]
  })

  if (!groups.length) {
    return <p className="text-sm text-gray-400">{t('No inputs declared.')}</p>
  }
  return (
    <>
      {groups.map(({ key, label, values, names }) => (
        <div key={key}>
          <h6 className="mb-1.5 text-xs font-semibold text-gray-300">
            {label}
          </h6>
          <dl className="space-y-1.5">
            {names.map((name) => {
              const value = values[name]
              const descriptor = Array.isArray(value) ? value[0] : value
              const options = Array.isArray(value)
                ? asRecord(value[1])
                : undefined
              const choices = Array.isArray(descriptor)
                ? descriptor
                : options?.options
              const kind = Array.isArray(choices)
                ? 'COMBO'
                : textValue(descriptor)
              const initial = jsonValue(options?.default)
              const tooltip = textValue(options?.tooltip)
              return (
                <div
                  key={name}
                  className="rounded-md bg-gray-950/70 px-2.5 py-2"
                >
                  <dt className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <bdi className="min-w-0 break-all font-mono text-xs text-gray-100">
                      {name}
                    </bdi>
                    {kind && (
                      <bdi className="break-all font-mono text-xs text-blue-300">
                        {kind}
                      </bdi>
                    )}
                  </dt>
                  {(initial !== undefined ||
                    tooltip ||
                    Array.isArray(choices)) && (
                    <dd className="mt-1 space-y-1 text-xs text-gray-400 [overflow-wrap:anywhere]">
                      {initial !== undefined && (
                        <p>
                          {t('Default value')}:{' '}
                          <bdi className="font-mono text-gray-300">
                            {initial}
                          </bdi>
                        </p>
                      )}
                      {Array.isArray(choices) && (
                        <p>
                          {t('Choices')}:{' '}
                          {choices.length ? (
                            <bdi className="font-mono text-gray-300">
                              {choices.slice(0, 6).map(jsonValue).join(', ')}
                            </bdi>
                          ) : (
                            <span>{t('None')}</span>
                          )}
                          {choices.length > 6 && (
                            <>
                              {' '}
                              ·{' '}
                              {t('{{count}} more in JSON', {
                                count: choices.length - 6,
                              })}
                            </>
                          )}
                        </p>
                      )}
                      {tooltip && <p dir="auto">{tooltip}</p>}
                    </dd>
                  )}
                </div>
              )
            })}
          </dl>
        </div>
      ))}
    </>
  )
}

function OutputFields({ schema }: { schema: NamedValues }) {
  const { t } = useNextTranslation()
  const outputs = Array.isArray(schema.output) ? schema.output : []
  const names = Array.isArray(schema.output_name) ? schema.output_name : []
  const lists = Array.isArray(schema.output_is_list)
    ? schema.output_is_list
    : []
  const tooltips = Array.isArray(schema.output_tooltips)
    ? schema.output_tooltips
    : []

  if (!outputs.length) {
    return <p className="text-sm text-gray-400">{t('No outputs declared.')}</p>
  }
  return (
    <ol className="space-y-1.5">
      {outputs.map((entry, index) => {
        const type = textValue(entry)
        const name = textValue(names[index]) ?? type
        const tooltip = textValue(tooltips[index])
        return (
          <li key={index} className="rounded-md bg-gray-950/70 px-2.5 py-2">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <bdi className="min-w-0 break-all font-mono text-xs text-gray-100">
                {name ?? t('Output {{number}}', { number: index + 1 })}
              </bdi>
              {type && type !== name && (
                <bdi className="break-all font-mono text-xs text-blue-300">
                  {type}
                </bdi>
              )}
              {lists[index] === true && (
                <span className="text-xs text-gray-400">{t('List')}</span>
              )}
            </div>
            {tooltip && (
              <p
                dir="auto"
                className="mt-1 text-xs text-gray-400 [overflow-wrap:anywhere]"
              >
                {tooltip}
              </p>
            )}
          </li>
        )
      })}
    </ol>
  )
}

function ComfyNodeDefinition({ node }: { node: NodeDefinition }) {
  const { t } = useNextTranslation()
  const [open, setOpen] = useState(false)
  const schema = node.schema
  const displayName =
    textValue(schema?.display_name) ?? textValue(node.name) ?? node.id
  const description = textValue(schema?.description)

  return (
    <li>
      <details
        className="group/node"
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary
          className={`${disclosureClass} grid min-h-16 grid-cols-[1.125rem_minmax(0,1fr)_1rem] items-center gap-3 px-3 py-2.5 transition-colors -outline-offset-2 hover:bg-[#2b3c5b] group-open/node:bg-[#283b5b] sm:gap-4 sm:px-5`}
        >
          <HiOutlineCube
            className="size-[1.125rem] text-[#b7cbed]"
            aria-hidden="true"
          />
          <span className="min-w-0">
            {displayName !== node.id && (
              <bdi className="block text-sm font-medium leading-5 text-[#f6f8ff] [overflow-wrap:anywhere]">
                {displayName}
              </bdi>
            )}
            <bdi
              dir="ltr"
              className={`block whitespace-pre-wrap [font-family:ui-monospace,monospace] [overflow-wrap:anywhere] ${
                displayName === node.id
                  ? 'text-sm leading-5 text-[#f6f8ff]'
                  : 'text-[0.8125rem] leading-[1.125rem] text-[#c0cde2]'
              }`}
            >
              {node.id}
            </bdi>
          </span>
          <HiChevronDown
            className="size-4 text-[#b7cbed] motion-safe:transition-transform group-open/node:rotate-180"
            aria-hidden="true"
          />
        </summary>
        {open && (
          <div className="space-y-3 border-t border-[#3d4f70] bg-[#111b2c] px-3 py-4 sm:px-5">
            {description && (
              <p
                dir="auto"
                className="whitespace-pre-wrap text-sm text-gray-300 [overflow-wrap:anywhere]"
              >
                {description}
              </p>
            )}
            {schema && Object.keys(schema).length ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="min-w-0 space-y-2.5">
                    <h5 className="text-sm font-semibold text-gray-100">
                      {t('Inputs')}
                    </h5>
                    <InputFields schema={schema} />
                  </div>
                  <div className="min-w-0 space-y-2.5">
                    <h5 className="text-sm font-semibold text-gray-100">
                      {t('Outputs')}
                    </h5>
                    <OutputFields schema={schema} />
                  </div>
                </div>
                <details className="rounded-md bg-gray-950/70 text-xs">
                  <summary
                    className={`${disclosureClass} flex items-center gap-3 rounded-md px-3 py-2.5 text-gray-300`}
                  >
                    {t('Raw node schema (JSON)')}
                  </summary>
                  <pre
                    dir="ltr"
                    tabIndex={0}
                    className="max-h-64 overflow-auto px-3 pb-3 text-gray-300"
                  >
                    {JSON.stringify(schema, null, 2)}
                  </pre>
                </details>
              </>
            ) : (
              <p className="text-sm text-gray-400">
                {t('No schema was recorded for this node.')}
              </p>
            )}
          </div>
        )}
      </details>
    </li>
  )
}

function ComfyNodeGroups({ nodes }: { nodes: NodeDefinition[] }) {
  const { t } = useNextTranslation()
  const groups = new Map<string, NodeDefinition[]>()

  for (const node of nodes) {
    const category =
      textValue(node.category) ?? textValue(node.schema?.category) ?? ''
    const group = groups.get(category)
    if (group) {
      group.push(node)
    } else {
      groups.set(category, [node])
    }
  }

  return (
    <div className="divide-y divide-[#435675] overflow-hidden rounded-xl border border-[#435675] bg-[#1c2a42]">
      {Array.from(groups, ([category, group]) => (
        <div key={category}>
          <h4 className="border-b border-[#435675] bg-[#2a3b59] px-3 py-2 text-[0.8125rem] font-medium leading-4 text-[#e7eefb] sm:px-5">
            <bdi className="whitespace-pre-wrap [overflow-wrap:anywhere]">
              {category || t('Uncategorized')}
            </bdi>
          </h4>
          <ul role="list" className="divide-y divide-[#3d4f70]">
            {group.map((node) => (
              <ComfyNodeDefinition key={node.id} node={node} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

export default function VersionComfyNodes({
  nodeId,
  version,
}: {
  nodeId: string
  version: string
}) {
  const { t } = useNextTranslation()
  const titleId = useId()
  const url = `/nodes/${encodeURIComponent(nodeId)}/versions/${encodeURIComponent(version)}/comfy-nodes`
  const query = useQuery({
    queryKey: [url],
    queryFn: async ({ signal }) =>
      nodeListSchema.parse(
        await customInstance<unknown>({ url, method: 'GET', signal })
      ),
    retry: false,
  })

  return (
    <section
      aria-labelledby={titleId}
      className="mt-6 border-t border-[#3f516e] pt-5"
    >
      <h3 id={titleId} className="mb-3 text-base font-semibold text-[#f6f8ff]">
        {t('ComfyUI nodes')}
      </h3>
      {query.isPending ? (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-gray-400"
        >
          <Spinner size="sm" aria-hidden="true" />
          {t('Loading ComfyUI nodes…')}
        </p>
      ) : query.isError ? (
        <div className="text-sm text-red-300">
          <p role="alert">{t('Could not load ComfyUI nodes.')}</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
            className="mt-1 text-blue-300 underline hover:text-blue-200 focus-visible:outline focus-visible:outline-blue-400 disabled:opacity-50"
          >
            {t('Retry')}
          </button>
        </div>
      ) : !query.data.indexed ? (
        <p className="text-sm text-gray-400">
          {t('ComfyUI nodes have not been indexed for this version yet.')}
        </p>
      ) : query.data.nodes.length === 0 ? (
        <p className="text-sm text-gray-400">
          {t('No ComfyUI nodes were found for this version.')}
        </p>
      ) : (
        <ComfyNodeGroups nodes={query.data.nodes} />
      )}
    </section>
  )
}
