// A photoluminescence spectrum lies on the same axis as a UV-Vis one, wavelengths in nm, so it
// is checked the same way.
export {
  MIN_POINTS,
  checkUvVisData as checkPlData,
  guessUvVisColumns as guessPlColumns,
  type UvVisColumns as PlColumns,
  type UvVisProblem as PlProblem,
} from './uvvisData'
