import {
  isSavableTool,
  projectsApi,
  type Json,
  type SavedAnalysisDetail,
  type ToolCode,
} from './api'

// Where a piece of work is saved: its project, its file and the analysis itself. A file opened
// from a project, and not yet saved with an analysis, has no analysis.
export interface SavedRef {
  projectId: string
  projectName: string
  datasetId: string | null
  analysisId: string | null
  analysisName: string | null
}

// Saved work opened in a tool: the file to read again, and what to restore once it is read.
export interface OpenedWork {
  tool: ToolCode
  // Null when the analysis was saved without a file, or its file has been deleted.
  file: File | null
  header: boolean
  settings: Json | null
  result: Json | null
  saved: SavedRef
  // Different every time something is opened, so the tool starts again from it.
  token: number
}

export class OpenError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OpenError'
  }
}

let opened = 0

function nextToken(): number {
  opened += 1
  return opened
}

// The header setting saved with an analysis, or the fallback.
export function savedHeader(settings: Json | null, fallback = true): boolean {
  const value = settings?.header
  return typeof value === 'boolean' ? value : fallback
}

export function refOf(analysis: SavedAnalysisDetail): SavedRef {
  return {
    projectId: analysis.project_id,
    projectName: analysis.project_name,
    datasetId: analysis.dataset_id,
    analysisId: analysis.id,
    analysisName: analysis.name,
  }
}

// A saved analysis with its file, ready to open in its tool.
export async function openAnalysis(id: string): Promise<OpenedWork> {
  const analysis = await projectsApi.analysis(id)
  if (!isSavableTool(analysis.tool)) throw new OpenError(`Unknown tool ${analysis.tool}`)
  const file =
    analysis.dataset_id === null
      ? null
      : await projectsApi.download(analysis.dataset_id, analysis.dataset_filename ?? 'file')
  return {
    tool: analysis.tool,
    file,
    header: savedHeader(analysis.settings),
    settings: analysis.settings,
    result: analysis.result,
    saved: refOf(analysis),
    token: nextToken(),
  }
}

// A saved file, to open in a tool as if it had just been uploaded.
export async function openDataset(id: string, tool: ToolCode): Promise<OpenedWork> {
  const dataset = await projectsApi.dataset(id)
  const file = await projectsApi.download(id, dataset.filename)
  return {
    tool,
    file,
    header: dataset.has_header,
    settings: null,
    result: null,
    saved: {
      projectId: dataset.project_id,
      projectName: dataset.project_name,
      datasetId: dataset.id,
      analysisId: null,
      analysisName: null,
    },
    token: nextToken(),
  }
}

// The address that opens saved work in the studio.
export function openAnalysisUrl(id: string): string {
  return `/?open=${encodeURIComponent(id)}`
}

export function openDatasetUrl(id: string, tool: ToolCode): string {
  return `/?file=${encodeURIComponent(id)}&tool=${tool}`
}
