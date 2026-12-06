import { notFound } from 'next/navigation'
import TemplateDetailClient from './TemplateDetailClient'
import { TEMPLATES_MAP } from './data'

// Unknown ids must answer a real 404, not a 200 "Template introuvable".
export const dynamicParams = false

export function generateStaticParams() {
  return Object.keys(TEMPLATES_MAP).map((id) => ({ id }))
}

export default async function TemplateDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  if (!Object.hasOwn(TEMPLATES_MAP, id)) notFound()
  return <TemplateDetailClient id={id} />
}
