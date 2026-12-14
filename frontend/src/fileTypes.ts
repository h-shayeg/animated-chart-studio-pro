// The files the backend can read: tables, the text files that instruments write (EDS spectra
// as EMSA files, and spectra exchanged as JCAMP-DX, among them), and mass spectra as mzML.
export const TABLE_EXTENSIONS = ['.csv', '.xlsx']
export const INSTRUMENT_EXTENSIONS = [
  '.txt',
  '.tsv',
  '.dat',
  '.xy',
  '.xye',
  '.asc',
  '.msa',
  '.emsa',
  '.jdx',
  '.dx',
  '.jcamp',
  '.mzml',
]

// For the accept attribute of a file input.
export const FILE_ACCEPT = [...TABLE_EXTENSIONS, ...INSTRUMENT_EXTENSIONS].join(',')
