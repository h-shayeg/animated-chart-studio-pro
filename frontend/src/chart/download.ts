// Gives the browser a file to save: a Blob, or a data URL such as a chart's picture.
export function saveFile(content: Blob | string, name: string): void {
  const url = typeof content === 'string' ? content : URL.createObjectURL(content)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // Freed a little later: some browsers start the download only after the click returns.
  if (typeof content !== 'string') setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function saveCsv(name: string, text: string): void {
  saveFile(new Blob([text], { type: 'text/csv;charset=utf-8' }), name)
}
