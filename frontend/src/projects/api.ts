import { apiError, sendJson, type ColumnInfo } from '../api'

// The tools whose work can be saved; each is the code of its feature and the id of its tab.
export type ToolCode =
  | 'chart'
  | 'xrd'
  | 'raman'
  | 'ftir'
  | 'uvvis'
  | 'pl'
  | 'xps'
  | 'eds'
  | 'xas'
  | 'nmr'
  | 'ms'
  | 'thermal'
  | 'tpdr'

export const SAVABLE_TOOLS: ToolCode[] = [
  'chart',
  'xrd',
  'raman',
  'ftir',
  'uvvis',
  'pl',
  'xps',
  'eds',
  'xas',
  'nmr',
  'ms',
  'thermal',
  'tpdr',
]

export function isSavableTool(value: string | null | undefined): value is ToolCode {
  return SAVABLE_TOOLS.includes(value as ToolCode)
}

export interface Usage {
  projects: number
  // The saved files and analyses together.
  storage_bytes: number
  // The limits of the plan; null means no limit.
  max_projects: number | null
  max_storage_bytes: number | null
}

export interface Project {
  id: string
  name: string
  description: string | null
  created_at: string
  updated_at: string
  dataset_count: number
  analysis_count: number
  size_bytes: number
}

export interface SavedDataset {
  id: string
  project_id: string
  project_name: string
  filename: string
  size_bytes: number
  row_count: number
  has_header: boolean
  columns: ColumnInfo[]
  created_at: string
}

export interface SavedAnalysis {
  id: string
  project_id: string
  project_name: string
  // The file it was run on; null when there was none or it has been deleted.
  dataset_id: string | null
  dataset_filename: string | null
  tool: string
  name: string
  size_bytes: number
  created_at: string
  updated_at: string
}

export type Json = Record<string, unknown>

export interface SavedAnalysisDetail extends SavedAnalysis {
  settings: Json
  result: Json | null
}

export interface ProjectDetail extends Project {
  datasets: SavedDataset[]
  analyses: SavedAnalysis[]
}

export interface NewAnalysis {
  tool: ToolCode
  name: string
  dataset_id: string | null
  settings: Json
  result: Json | null
}

const PROJECTS = '/api/v1/projects'

async function uploadDataset(projectId: string, file: File, header: boolean) {
  const body = new FormData()
  body.append('file', file)
  body.append('header', String(header))
  const response = await fetch(`${PROJECTS}/${projectId}/datasets`, { method: 'POST', body })
  if (!response.ok) throw await apiError(response)
  return (await response.json()) as SavedDataset
}

// The saved file as it was uploaded, as a File that the tools can read again.
async function downloadDataset(datasetId: string, filename: string): Promise<File> {
  const response = await fetch(fileUrl(datasetId))
  if (!response.ok) throw await apiError(response)
  return new File([await response.blob()], filename)
}

export function fileUrl(datasetId: string): string {
  return `/api/v1/datasets/${datasetId}/file`
}

export const projectsApi = {
  usage: () => sendJson<Usage>('GET', '/api/v1/usage'),
  list: () => sendJson<Project[]>('GET', PROJECTS),
  create: (name: string, description: string | null = null) =>
    sendJson<Project>('POST', PROJECTS, { name, description }),
  get: (id: string) => sendJson<ProjectDetail>('GET', `${PROJECTS}/${id}`),
  update: (id: string, changes: { name?: string; description?: string | null }) =>
    sendJson<Project>('PATCH', `${PROJECTS}/${id}`, changes),
  remove: (id: string) => sendJson<undefined>('DELETE', `${PROJECTS}/${id}`),

  upload: uploadDataset,
  dataset: (id: string) => sendJson<SavedDataset>('GET', `/api/v1/datasets/${id}`),
  download: downloadDataset,
  removeDataset: (id: string) => sendJson<undefined>('DELETE', `/api/v1/datasets/${id}`),

  saveAnalysis: (projectId: string, analysis: NewAnalysis) =>
    sendJson<SavedAnalysis>('POST', `${PROJECTS}/${projectId}/analyses`, analysis),
  recent: (limit = 10) => sendJson<SavedAnalysis[]>('GET', `/api/v1/analyses?limit=${limit}`),
  analysis: (id: string) => sendJson<SavedAnalysisDetail>('GET', `/api/v1/analyses/${id}`),
  renameAnalysis: (id: string, name: string) =>
    sendJson<SavedAnalysis>('PATCH', `/api/v1/analyses/${id}`, { name }),
  saveOver: (id: string, settings: Json, result: Json | null) =>
    sendJson<SavedAnalysis>('PATCH', `/api/v1/analyses/${id}`, { settings, result }),
  removeAnalysis: (id: string) => sendJson<undefined>('DELETE', `/api/v1/analyses/${id}`),
}
